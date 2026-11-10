import { sendExtensionMessage, type ExtensionMessage, type HubState } from "../call/protocol";
import { callStateLabel, renderTicketLine } from "../call/ui";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const titleEl = $<HTMLElement>("call-title");
const connectionNameEl = $<HTMLElement>("call-connection");
const callerNameEl = $<HTMLElement>("call-caller-name");
const callerEl = $<HTMLElement>("call-caller");
const ticketLineEl = $<HTMLElement>("call-ticket");
const errorEl = $<HTMLElement>("call-error");
const answerBtn = $<HTMLButtonElement>("call-answer");
const hangupBtn = $<HTMLButtonElement>("call-hangup");

let shownConnectionId = "";

async function closeWindow(): Promise<void> {
  const win = await chrome.windows.getCurrent();
  if (win.id !== undefined) await chrome.windows.remove(win.id);
}

function render(state: HubState): void {
  const call = state.connections.find((connection) => connection.phase !== "idle");
  if (!call) {
    void closeWindow();
    return;
  }

  shownConnectionId = call.id;
  const ringing = call.phase === "ringing";
  titleEl.textContent = callStateLabel(call.phase);
  connectionNameEl.textContent = call.name;
  callerNameEl.textContent = call.callerName;
  callerNameEl.hidden = !call.callerName;
  callerEl.textContent = call.caller || "-";
  renderTicketLine(ticketLineEl, call.ticketText, call.ticketUrl);

  answerBtn.hidden = !ringing;
  answerBtn.disabled = call.answering;
  answerBtn.textContent = call.answering ? "Atendendo..." : "Atender";
  hangupBtn.textContent = ringing ? "Recusar" : "Desligar";

  errorEl.textContent = call.error;
  errorEl.hidden = !call.error;
}

answerBtn.addEventListener("click", () => {
  sendExtensionMessage({ type: "answer", id: shownConnectionId });
});

hangupBtn.addEventListener("click", () => {
  sendExtensionMessage({ type: "hangup", id: shownConnectionId });
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
  if (message.type === "state") render(message.state);
});

sendExtensionMessage({ type: "get-state" });
