// Relay — Copyright (C) 2026 David Ambrozio
// SPDX-License-Identifier: GPL-3.0-or-later

import { MessageChannelMain, type MessagePortMain, type WebContents } from "electron";
import type { AudioBackend, AudioInput, AudioMode } from "./audioBackend";
import { linuxAudio } from "./audio.linux";
import { windowsAudio } from "./audio.windows";

const backend: AudioBackend = process.platform === "linux" ? linuxAudio : windowsAudio;
const BYTES_PER_FRAME = 8; // float32 x 2 channels

export function isAudioAvailable(): boolean {
  return backend.available();
}

interface Capture {
  /** Identifies this capture, so stopping an old one can't stop its successor. */
  id: number;
  input: AudioInput;
  port: MessagePortMain;
}

const captures = new Map<number, Capture>();
let nextCaptureId = 1;

/**
 * Starts audio capture for a renderer and hands it a MessagePort that receives
 * ArrayBuffers of interleaved float32 48 kHz stereo PCM. Replaces any
 * capture that renderer already had (switching sources mid-broadcast).
 * Resolves with the capture's id, for stopAudio.
 */
export async function startAudio(contents: WebContents, sourceId: string, choose: (labels: string[]) => Promise<number>): Promise<{ id: number; mode: AudioMode }> {
  const input = await backend.start(sourceId, choose);
  if (contents.isDestroyed()) {
    input.stop();
    throw new Error("Audio client closed");
  }
  stopAudio(contents.id);
  const { child, mode } = input;
  const { port1, port2 } = new MessageChannelMain();
  const id = nextCaptureId++;
  captures.set(contents.id, { id, input, port: port1 });
  contents.postMessage("audio:port", null, [port2]);
  port1.start();

  // stdout chunks don't respect frame boundaries; carry the remainder.
  let remainder = Buffer.alloc(0);
  child.stdout.on("data", (chunk: Buffer) => {
    const data = remainder.length ? Buffer.concat([remainder, chunk]) : chunk;
    const usable = data.length - (data.length % BYTES_PER_FRAME);
    remainder = Buffer.from(data.subarray(usable));
    if (usable === 0) return;
    // Copy into a fresh, aligned ArrayBuffer (Node's pooled Buffers share theirs).
    const frames = new Uint8Array(usable);
    frames.set(data.subarray(0, usable));
    port1.postMessage(frames.buffer);
  });
  child.stderr.on("data", (line: Buffer) => console.log("[audio]", String(line).trim()));
  const onDestroyed = () => stopAudio(contents.id, id);
  child.on("error", (error) => console.warn("Audio capture failed", error));
  child.on("close", (code) => {
    contents.removeListener("destroyed", onDestroyed);
    if (captures.get(contents.id)?.input === input) captures.delete(contents.id);
    port1.close();
    if (code) console.warn("Audio capture exited with code", code);
  });
  contents.once("destroyed", onDestroyed);
  return { id, mode };
}

/** Stops a renderer's capture; with `captureId`, only if it's still that one. */
export function stopAudio(contentsId: number, captureId?: number) {
  const capture = captures.get(contentsId);
  if (!capture || (captureId !== undefined && capture.id !== captureId)) return;
  captures.delete(contentsId);
  capture.port.close();
  capture.input.stop();
}

export function stopAllAudio() {
  for (const id of [...captures.keys()]) stopAudio(id);
}
