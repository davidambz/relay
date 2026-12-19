// Relay — Copyright (C) 2026 David Ambrozio
// SPDX-License-Identifier: GPL-3.0-or-later

import { promisify } from "node:util";
import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import path from "node:path";
import type { AudioBackend } from "./audioBackend";

export function findTool(name: string, searchPath = process.env.PATH ?? ""): string | undefined {
  for (const dir of searchPath.split(path.delimiter)) {
    if (!path.isAbsolute(dir)) continue;
    const file = path.join(dir, name);
    try {
      accessSync(file, constants.X_OK);
      if (statSync(file).isFile()) return file;
    } catch {
      // Missing or not executable. Try the next PATH entry.
    }
  }
}

/** Leave the first chunk buffered for the shared PCM forwarder. */
export function waitForPcm(child: ChildProcessWithoutNullStreams): Promise<void> {
  return new Promise((resolve, reject) => {
    function finish(error?: Error) {
      clearTimeout(timer);
      child.stdout.off("readable", onReadable);
      child.off("error", finish);
      child.off("exit", onExit);
      if (error) reject(error);
      else resolve();
    }
    function onReadable() {
      if (child.stdout.readableLength > 0) finish();
    }
    function onExit() {
      finish(new Error("Playback stream unavailable"));
    }
    const timer = setTimeout(() => finish(new Error("Timed out waiting for output audio")), 3000);
    child.once("error", finish);
    child.once("exit", onExit);
    child.stdout.on("readable", onReadable);
  });
}

interface PipeWireNode {
  type?: string;
  info?: { props?: Record<string, unknown> };
}

export function playbackStreams(nodes: PipeWireNode[]) {
  return nodes.flatMap((node) => {
    const props = node.info?.props;
    if (node.type !== "PipeWire:Interface:Node" || props?.["media.class"] !== "Stream/Output/Audio") return [];
    const serial = String(props["object.serial"]);
    if (!/^[1-9]\d*$/.test(serial)) return [];
    const app = props["application.name"] || props["application.process.binary"] || props["node.name"];
    if (typeof app !== "string" || !app.trim()) return [];
    const media = props["media.name"];
    const identity = [app, media, props["application.id"], props["application.process.binary"], props["node.name"]].join(" ");
    if (/discord|vesktop|webcord|legcord|armcord/i.test(identity)) return [];
    if (/^(communication|phone)$/i.test(String(props["media.role"]))) return [];
    const label = typeof media === "string" && media !== app ? `${app} — ${media}` : app;
    return [{ serial, label: label.replace(/[\r\n]/g, " ").slice(0, 100) }];
  });
}

async function listStreams(dump: string) {
  const { stdout } = await promisify(execFile)(dump, [], { timeout: 3000, maxBuffer: 16 * 1024 * 1024 });
  return playbackStreams(JSON.parse(stdout));
}

export const linuxAudio: AudioBackend = {
  available: () => !!findTool("pw-record") && !!findTool("pw-dump"),
  async start(_sourceId, choose) {
    const exe = findTool("pw-record");
    const dump = findTool("pw-dump");
    if (!exe || !dump) throw new Error("PipeWire tools not found on PATH");
    const streams = await listStreams(dump);
    const selected = streams[await choose(streams.map((stream) => stream.label))];
    if (!selected) throw new Error("No playback stream selected");
    // The app may have stopped while the dialog was open. Use the stable
    // serial, never a reusable node ID or the default input/output.
    const current = await listStreams(dump);
    if (!current.some((stream) => stream.serial === selected.serial)) throw new Error("Playback stream closed");
    const child = spawn(exe, [
      "--raw", "--format", "f32", "--rate", "48000", "--channels", "2", "--latency", "20ms",
      "--target", selected.serial, "--properties", "{ node.dont-fallback = true node.dont-reconnect = true }", "-",
    ]);
    try {
      await waitForPcm(child);
    } catch (error) {
      child.kill();
      throw error;
    }
    return { child, mode: { kind: "stream" }, stop: () => child.kill() };
  },
};
