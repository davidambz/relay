// Relay — Copyright (C) 2026 David Ambrozio
// SPDX-License-Identifier: GPL-3.0-or-later

import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, expect, it, vi } from "vitest";
import { findTool, playbackStreams, waitForPcm } from "./audio.linux";

function capture() {
  const child = Object.assign(new EventEmitter(), { stdout: new PassThrough() });
  const ready = waitForPcm(child as unknown as ChildProcessWithoutNullStreams);
  return { child, ready };
}

afterEach(() => vi.useRealTimers());

it("keeps listening after an empty notification and preserves the first PCM frame", async () => {
  const { child, ready } = capture();
  child.stdout.emit("readable");
  const frame = Buffer.alloc(8, 1);
  child.stdout.write(frame);
  await ready;
  expect(child.stdout.listenerCount("readable")).toBe(0);
  expect(child.stdout.read()).toEqual(frame);
  expect(child.listenerCount("exit")).toBe(0);
});

it("cleans up on startup timeout", async () => {
  vi.useFakeTimers();
  const { child, ready } = capture();
  vi.advanceTimersByTime(3000);
  await expect(ready).rejects.toThrow("Timed out");
  expect(child.stdout.listenerCount("readable")).toBe(0);
  expect(child.listenerCount("error")).toBe(0);
});

it("rejects early exit with no audio", async () => {
  const { child, ready } = capture();
  child.emit("exit", 1);
  await expect(ready).rejects.toThrow("unavailable");
  expect(child.stdout.listenerCount("readable")).toBe(0);
});

it.runIf(process.platform === "linux")("finds executable pw-record on PATH and skips non-executable files", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "relay-path-"));
  try {
    const bin = path.join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(path.join(dir, "pw-record"), "", { mode: 0o644 });
    expect(findTool("pw-record", dir)).toBeUndefined();
    const exe = path.join(bin, "pw-record");
    writeFileSync(exe, "", { mode: 0o755 });
    expect(findTool("pw-record", [dir, bin].join(path.delimiter))).toBe(exe);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("offers only individual playback streams and filters voice calls", () => {
  const node = (app: string, props = {}) => ({
    type: "PipeWire:Interface:Node",
    info: { props: { "media.class": "Stream/Output/Audio", "object.serial": 53, "application.name": app, ...props } },
  });
  expect(playbackStreams([
    node("Game"), node("Discord Canary"), node("Vesktop"), node("Browser", { "media.name": "Discord" }),
    node("App", { "application.process.binary": "discordptb" }), node("Call", { "media.role": "Communication" }),
    node("Speaker", { "media.class": "Audio/Sink" }), node("Mic", { "media.class": "Audio/Source" }),
    node("Invalid", { "object.serial": 0 }),
  ])).toEqual([{ serial: "53", label: "Game" }]);
});
