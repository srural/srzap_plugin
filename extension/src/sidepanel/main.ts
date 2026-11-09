import { PROFILES_KEY, loadStore, type Profile } from "../settings";
import type { RegisteredCall } from "../ticketz/call-sync";
import { Connection } from "./connection";

const HISTORY_LIMIT = 20;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const setupNotice = $<HTMLElement>("setup-notice");
const connectionList = $<HTMLUListElement>("connection-list");
const connectionTemplate = $<HTMLTemplateElement>("connection-template");
const historyList = $<HTMLUListElement>("history-list");
const historyEmpty = $<HTMLElement>("history-empty");
const micNotice = $<HTMLElement>("mic-notice");

interface ConnectionEntry {
  connection: Connection;
  snapshot: string;
}

const entries = new Map<string, ConnectionEntry>();
let queue: Promise<void> = Promise.resolve();

function addHistoryEntry(record: RegisteredCall, connectionName: string): void {
  const item = document.createElement("li");
  item.className = "history-item";

  const info = document.createElement("div");
  const number = document.createElement("strong");
  number.textContent = record.number;
  const details = document.createElement("span");
  details.className = "muted";
  details.textContent = `${connectionName} · ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
  info.append(number, " ", details);

  item.append(info);
  historyList.prepend(item);
  while (historyList.children.length > HISTORY_LIMIT) {
    historyList.lastElementChild?.remove();
  }
  historyEmpty.hidden = true;
}

async function removeEntry(id: string, entry: ConnectionEntry): Promise<void> {
  entries.delete(id);
  await entry.connection.stop();
  entry.connection.element.remove();
}

function entryFor(profile: Profile): ConnectionEntry {
  const existing = entries.get(profile.id);
  if (existing) return existing;
  const created: ConnectionEntry = {
    connection: new Connection(connectionTemplate, addHistoryEntry),
    snapshot: "",
  };
  entries.set(profile.id, created);
  return created;
}

async function applyStore(): Promise<void> {
  const { profiles } = await loadStore();
  setupNotice.hidden = profiles.length > 0;

  const ids = new Set(profiles.map((profile) => profile.id));
  await Promise.all(
    [...entries]
      .filter(([id]) => !ids.has(id))
      .map(([id, entry]) => removeEntry(id, entry)),
  );

  const starts: Promise<void>[] = [];
  for (const profile of profiles) {
    const entry = entryFor(profile);
    connectionList.append(entry.connection.element);
    const snapshot = JSON.stringify(profile);
    if (entry.snapshot !== snapshot) {
      entry.snapshot = snapshot;
      starts.push(entry.connection.configure(profile));
    }
  }
  await Promise.all(starts);
}

function refreshConnections(): void {
  queue = queue
    .then(applyStore)
    .catch((error: unknown) => console.error("Falha ao atualizar as conexões", error));
}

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
    refreshConnections();
  }
});

void refreshMicNotice();
refreshConnections();
