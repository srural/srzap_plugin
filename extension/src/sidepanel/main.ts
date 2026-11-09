import {
  PROFILES_KEY,
  findActiveProfile,
  isSipConfigured,
  isTicketzConfigured,
  loadStore,
  saveStore,
  type Profile,
  type ProfileStore,
} from "../settings";
import { Softphone, type SoftphoneHandlers } from "../sip/softphone";
import {
  addCallNote,
  callAnsweredNote,
  callEndedNote,
  isInternalExtension,
  registerIncomingCall,
  type RegisteredCall,
} from "../ticketz/call-sync";
import { digitsOnly } from "../ticketz/client";

const HISTORY_LIMIT = 20;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const regStatus = $<HTMLSpanElement>("reg-status");
const setupNotice = $<HTMLElement>("setup-notice");
const callCard = $<HTMLElement>("call-card");
const callState = $<HTMLElement>("call-state");
const callerNumber = $<HTMLElement>("caller-number");
const ticketLine = $<HTMLElement>("ticket-line");
const answerBtn = $<HTMLButtonElement>("answer-btn");
const hangupBtn = $<HTMLButtonElement>("hangup-btn");
const errorBox = $<HTMLElement>("error-box");
const historyList = $<HTMLUListElement>("history-list");
const historyEmpty = $<HTMLElement>("history-empty");
const micNotice = $<HTMLElement>("mic-notice");
const profileSwitch = $<HTMLElement>("profile-switch");
const profileSelect = $<HTMLSelectElement>("profile-select");

type CallPhase = "idle" | "ringing" | "active";

let softphone: Softphone | null = null;
let phase: CallPhase = "idle";
let currentRecord: Promise<RegisteredCall | null> = Promise.resolve(null);
let answeredAt: Date | null = null;
let currentCallerId = "";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Erro inesperado.";
}

function setRegistration(registered: boolean, detail: string): void {
  regStatus.textContent = detail;
  regStatus.classList.toggle("pill-ok", registered);
}

function showError(message: string): void {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

function clearError(): void {
  errorBox.hidden = true;
  errorBox.textContent = "";
}

function renderCall(): void {
  callCard.hidden = phase === "idle";
  answerBtn.hidden = phase !== "ringing";
  hangupBtn.hidden = phase === "idle";
  hangupBtn.textContent = phase === "ringing" ? "Recusar" : "Desligar";
  callState.textContent = phase === "ringing" ? "Chamada recebida" : "Em ligação";
  if (phase === "idle") {
    ticketLine.textContent = "";
  }
}

function showTicketLine(text: string, url?: string): void {
  ticketLine.textContent = "";
  if (!url) {
    ticketLine.textContent = text;
    return;
  }
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = text;
  ticketLine.append(link);
}

function addHistoryEntry(record: RegisteredCall): void {
  const item = document.createElement("li");
  item.className = "history-item";

  const info = document.createElement("div");
  const number = document.createElement("strong");
  number.textContent = record.number;
  const time = document.createElement("span");
  time.className = "muted";
  time.textContent = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  info.append(number, " ", time);

  item.append(info);
  historyList.prepend(item);
  while (historyList.children.length > HISTORY_LIMIT) {
    historyList.lastElementChild?.remove();
  }
  historyEmpty.hidden = true;
}

async function registerCallInTicketz(profile: Profile, callerId: string): Promise<RegisteredCall | null> {
  if (isInternalExtension(callerId)) {
    showTicketLine("Ramal interno: a liga\u00e7\u00e3o n\u00e3o foi registrada.");
    return null;
  }

  if (!isTicketzConfigured(profile)) {
    showTicketLine("Ticketz não configurado: a ligação não foi registrada.");
    return null;
  }

  showTicketLine("Registrando ligação no Ticketz...");
  try {
    const record = await registerIncomingCall(profile, callerId);
    showTicketLine(
      record.reusedTicket ? "Ligação adicionada ao ticket existente" : "Novo ticket criado para a ligação",
      record.ticketUrl,
    );
    addHistoryEntry(record);
    return record;
  } catch (error) {
    showTicketLine("Não foi possível registrar a ligação no Ticketz.");
    showError(errorMessage(error));
    return null;
  }
}

async function logCallNote(profile: Profile, note: string): Promise<void> {
  const record = await currentRecord;
  if (!record) return;
  try {
    await addCallNote(profile, record, note);
  } catch (error) {
    showError(errorMessage(error));
  }
}

function createHandlers(profile: Profile): SoftphoneHandlers {
  return {
    onRegistrationChange: (registered, detail) => setRegistration(registered, detail),
    onIncomingCall: (callerId) => {
      clearError();
      phase = "ringing";
      currentCallerId = callerId;
      callerNumber.textContent = digitsOnly(callerId) || "Número desconhecido";
      renderCall();
      answeredAt = null;
      currentRecord = Promise.resolve(null);
    },
    onCallActive: () => {
      phase = "active";
      answeredAt = new Date();
      renderCall();
      currentRecord = registerCallInTicketz(profile, currentCallerId);
      void logCallNote(profile, callAnsweredNote(answeredAt));
    },
    onCallEnded: () => {
      const endedAt = new Date();
      phase = "idle";
      renderCall();
      if (answeredAt) void logCallNote(profile, callEndedNote(answeredAt, endedAt));
      answeredAt = null;
    },
  };
}

function renderProfileSelect(store: ProfileStore): void {
  profileSwitch.hidden = store.profiles.length === 0;
  profileSelect.replaceChildren(
    ...store.profiles.map((profile) => {
      const option = document.createElement("option");
      option.value = profile.id;
      option.textContent = profile.name;
      return option;
    }),
  );
  profileSelect.value = store.activeId ?? "";
}

async function startSoftphone(): Promise<void> {
  await softphone?.stop();
  softphone = null;

  const store = await loadStore();
  renderProfileSelect(store);
  const profile = findActiveProfile(store);
  setupNotice.hidden = profile !== null && isSipConfigured(profile) && isTicketzConfigured(profile);
  if (!profile || !isSipConfigured(profile)) {
    setRegistration(false, "Não configurado");
    return;
  }

  softphone = new Softphone(profile, createHandlers(profile));
  try {
    await softphone.start();
  } catch (error) {
    setRegistration(false, "Falha na conexão");
    showError(errorMessage(error));
  }
}

answerBtn.addEventListener("click", () => {
  clearError();
  answerBtn.disabled = true;
  answerBtn.textContent = "Atendendo...";
  softphone
    ?.answer()
    .catch((error: unknown) => showError(errorMessage(error)))
    .finally(() => {
      answerBtn.disabled = false;
      answerBtn.textContent = "Atender";
    });
});

hangupBtn.addEventListener("click", () => {
  softphone?.hangup().catch((error: unknown) => showError(errorMessage(error)));
});

profileSelect.addEventListener("change", async () => {
  const store = await loadStore();
  await saveStore({ ...store, activeId: profileSelect.value });
});

$<HTMLButtonElement>("open-settings").addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

$<HTMLButtonElement>("open-mic-permission").addEventListener("click", () => {
  void chrome.tabs.create({ url: chrome.runtime.getURL("microphone.html") });
});

async function refreshMicNotice(): Promise<void> {
  try {
    const permission = await navigator.permissions.query({ name: "microphone" as PermissionName });
    const applyState = () => {
      micNotice.hidden = permission.state === "granted";
    };
    applyState();
    permission.onchange = applyState;
  } catch {
    micNotice.hidden = false;
  }
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void refreshMicNotice();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && PROFILES_KEY in changes) {
    void startSoftphone();
  }
});

renderCall();
void refreshMicNotice();
void startSoftphone();
