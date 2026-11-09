import { loadStore, PROFILES_KEY } from "./settings";
import { sendExtensionMessage, type ExtensionMessage } from "./call/protocol";

const CALL_WINDOW_KEY = "callWindowId";
const CALL_WINDOW_SIZE = { width: 380, height: 520 };

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error: unknown) => console.error("Falha ao configurar o painel lateral", error));

let offscreenDocument: Promise<void> | null = null;

function ensureOffscreen(): Promise<void> {
  if (!offscreenDocument) offscreenDocument = createOffscreen();
  return offscreenDocument;
}

async function createOffscreen(): Promise<void> {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: [chrome.offscreen.Reason.WEB_RTC, chrome.offscreen.Reason.USER_MEDIA],
    justification: "Manter o softphone SIP registrado e tocar o áudio das ligações em segundo plano.",
  });
}

async function sendStoredProfiles(): Promise<void> {
  const { profiles } = await loadStore();
  sendExtensionMessage({ type: "apply-profiles", profiles });
}

async function callWindowPosition(): Promise<chrome.windows.CreateData> {
  const host = await chrome.windows.getLastFocused().catch(() => null);
  if (!host || host.state === "minimized") return {};
  const { left, top, width, height } = host;
  if (left === undefined || top === undefined || width === undefined || height === undefined) return {};
  return {
    left: Math.round(left + (width - CALL_WINDOW_SIZE.width) / 2),
    top: Math.round(top + (height - CALL_WINDOW_SIZE.height) / 2),
  };
}

async function openCallWindow(): Promise<void> {
  const stored = await chrome.storage.session.get(CALL_WINDOW_KEY);
  const existingId = stored[CALL_WINDOW_KEY];
  if (typeof existingId === "number" && (await chrome.windows.get(existingId).catch(() => null))) {
    await chrome.windows.update(existingId, { focused: true });
    return;
  }

  const win = await chrome.windows.create({
    url: chrome.runtime.getURL("call-popup.html"),
    type: "popup",
    focused: true,
    ...CALL_WINDOW_SIZE,
    ...(await callWindowPosition()),
  });
  if (win.id !== undefined) await chrome.storage.session.set({ [CALL_WINDOW_KEY]: win.id });
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
  if (message.type === "offscreen-ready") void sendStoredProfiles();
  if (message.type === "incoming-call") void openCallWindow();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && PROFILES_KEY in changes) void sendStoredProfiles();
});

chrome.runtime.onStartup.addListener(() => {
  void ensureOffscreen();
});

void ensureOffscreen().catch((error: unknown) => console.error("Falha ao iniciar o softphone", error));
