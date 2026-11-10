import {
  sendExtensionMessage,
  type ConnectionState,
  type ExtensionMessage,
  type HistoryItem,
  type HubState,
} from "../call/protocol";
import { callStateLabel, renderTicketLine } from "../call/ui";
import { renderDialer } from "./dialer";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const find = <T extends HTMLElement>(root: ParentNode, selector: string) => root.querySelector(selector) as T;

const setupNotice = $<HTMLElement>("setup-notice");
const connectionList = $<HTMLUListElement>("connection-list");
const connectionTemplate = $<HTMLTemplateElement>("connection-template");
const historyList = $<HTMLUListElement>("history-list");
const historyEmpty = $<HTMLElement>("history-empty");
const micNotice = $<HTMLElement>("mic-notice");

const cards = new Map<string, HTMLLIElement>();
let renderedHistory = "";

function createCard(id: string): HTMLLIElement {
  const fragment = connectionTemplate.content.cloneNode(true) as DocumentFragment;
  const card = fragment.firstElementChild as HTMLLIElement;
  find<HTMLButtonElement>(card, ".answer-btn").addEventListener("click", () => {
    sendExtensionMessage({ type: "answer", id });
  });
  find<HTMLButtonElement>(card, ".hangup-btn").addEventListener("click", () => {
    sendExtensionMessage({ type: "hangup", id });
  });
  return card;
}

function updateCard(card: HTMLLIElement, connection: ConnectionState): void {
  const ringing = connection.phase === "ringing";

  find(card, ".connection-name").textContent = connection.name;
  const status = find(card, ".connection-status");
  status.textContent = connection.statusText;
  status.classList.toggle("pill-ok", connection.registered);

  find(card, ".connection-call").hidden = connection.phase === "idle";
  find(card, ".call-state").textContent = callStateLabel(connection.phase);
  const callerName = find(card, ".caller-name");
  callerName.textContent = connection.callerName;
  callerName.hidden = !connection.callerName;
  find(card, ".caller").textContent = connection.caller || "-";
  renderTicketLine(find(card, ".ticket-line"), connection.ticketText, connection.ticketUrl);

  const answerBtn = find<HTMLButtonElement>(card, ".answer-btn");
  answerBtn.hidden = !ringing;
  answerBtn.disabled = connection.answering;
  answerBtn.textContent = connection.answering ? "Atendendo..." : "Atender";

  const hangupBtn = find<HTMLButtonElement>(card, ".hangup-btn");
  hangupBtn.hidden = connection.phase === "idle";
  hangupBtn.textContent = ringing ? "Recusar" : "Desligar";

  const errorEl = find(card, ".error-box");
  errorEl.textContent = connection.error;
  errorEl.hidden = !connection.error;
}

function renderConnections(connections: ConnectionState[]): void {
  setupNotice.hidden = connections.length > 0;

  const ids = new Set(connections.map((connection) => connection.id));
  for (const [id, card] of cards) {
    if (!ids.has(id)) {
      card.remove();
      cards.delete(id);
    }
  }

  for (const connection of connections) {
    let card = cards.get(connection.id);
    if (!card) {
      card = createCard(connection.id);
      cards.set(connection.id, card);
    }
    updateCard(card, connection);
    if (!card.isConnected) connectionList.append(card);
  }
}

function historyItem(entry: HistoryItem): HTMLLIElement {
  const item = document.createElement("li");
  item.className = "history-item";

  const info = document.createElement("div");
  const number = document.createElement("strong");
  number.textContent = entry.number;
  const details = document.createElement("span");
  details.className = "muted";
  const time = new Date(entry.time).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  details.textContent = `${entry.connectionName} · ${time}`;
  info.append(number, " ", details);

  item.append(info);
  return item;
}

function renderHistory(history: HistoryItem[]): void {
  historyEmpty.hidden = history.length > 0;
  const key = JSON.stringify(history);
  if (key === renderedHistory) return;
  renderedHistory = key;
  historyList.replaceChildren(...history.map(historyItem));
}

function renderState(state: HubState): void {
  renderConnections(state.connections);
  renderDialer(state.connections);
  renderHistory(state.history);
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

chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
  if (message.type === "state") renderState(message.state);
});

void refreshMicNotice();
sendExtensionMessage({ type: "get-state" });
