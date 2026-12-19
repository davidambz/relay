// Relay — Copyright (C) 2026 David Ambrozio
// SPDX-License-Identifier: GPL-3.0-or-later

import { useCallback, useEffect, useState } from "react";
import { usePlatform } from "../platform/PlatformContext";

const KEY = "broadcast.audio";

/** A playback stream must be chosen afresh for each broadcast. */
export function useBroadcastAudio(): [boolean, (enabled: boolean) => void] {
  const { storage, capabilities } = usePlatform();
  const optIn = capabilities.audioPicker;
  const [enabled, setEnabledState] = useState(!optIn);

  useEffect(() => {
    if (optIn) return;
    let cancelled = false;
    void storage.get<unknown>(KEY).then((stored) => {
      if (!cancelled && typeof stored === "boolean") setEnabledState(stored);
    });
    return () => {
      cancelled = true;
    };
  }, [storage, optIn]);

  const setEnabled = useCallback(
    (next: boolean) => {
      setEnabledState(next);
      if (!optIn) void storage.set(KEY, next);
    },
    [storage, optIn],
  );

  return [enabled, setEnabled];
}
