// Relay — Copyright (C) 2026 David Ambrozio
// SPDX-License-Identifier: GPL-3.0-or-later

import { app } from "electron";
import { resolveSupportedLocale } from "@relay/core";

// The few texts the main process shows itself, in the
// system language like the UI. The UI's own strings live in packages/ui.

interface MainStrings {
  chooseAudio: string;
  noAudio: string;
  videoOnly: string;
  chooseSource: string;
  cancel: string;
  trayOpen: string;
  trayQuit: string;
  tooltipIdle: string;
  tooltipBroadcasting: string;
  tooltipWatching: string;
  hintTitle: string;
  hintBody: string;
}

const STRINGS: Record<"en" | "pt-BR", MainStrings> = {
  en: {
    chooseAudio: "Which audio stream do you want to share?",
    noAudio: "No playback streams found. Start playback before sharing sound.",
    videoOnly: "Video only",
    chooseSource: "Which screen or window do you want to share?",
    cancel: "Cancel",
    trayOpen: "Open Relay",
    trayQuit: "Quit",
    tooltipIdle: "Relay",
    tooltipBroadcasting: "Relay: on air",
    tooltipWatching: "Relay: watching",
    hintTitle: "Relay is still running",
    hintBody: "It stays here in the notification area. To close it for good, right-click the icon and choose Quit.",
  },
  "pt-BR": {
    chooseAudio: "Qual fonte de áudio você quer compartilhar?",
    noAudio: "Nenhuma fonte de áudio disponível. Inicie a reprodução antes de transmitir som.",
    videoOnly: "Somente vídeo",
    chooseSource: "Qual tela ou janela você quer compartilhar?",
    cancel: "Cancelar",
    trayOpen: "Abrir o Relay",
    trayQuit: "Sair",
    tooltipIdle: "Relay",
    tooltipBroadcasting: "Relay: no ar",
    tooltipWatching: "Relay: assistindo",
    hintTitle: "O Relay continua aberto",
    hintBody: "Ele fica aqui na área de notificação. Para fechar de vez, clique com o botão direito no ícone e escolha Sair.",
  },
};

export type { MainStrings };

export function mainStrings(): MainStrings {
  const tag = app.getPreferredSystemLanguages()[0] ?? app.getLocale();
  return STRINGS[resolveSupportedLocale(tag, ["en", "pt-BR"] as const, "en")];
}
