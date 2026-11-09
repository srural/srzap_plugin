import type { Profile } from "../settings";

export type CallPhase = "idle" | "ringing" | "active";

export interface ConnectionState {
  id: string;
  name: string;
  registered: boolean;
  statusText: string;
  phase: CallPhase;
  caller: string;
  ticketText: string;
  ticketUrl: string;
  error: string;
  answering: boolean;
}

export interface HistoryItem {
  number: string;
  connectionName: string;
  time: string;
}

export interface HubState {
  connections: ConnectionState[];
  history: HistoryItem[];
}

export type ExtensionMessage =
  | { type: "offscreen-ready" }
  | { type: "incoming-call" }
  | { type: "apply-profiles"; profiles: Profile[] }
  | { type: "get-state" }
  | { type: "state"; state: HubState }
  | { type: "answer"; id: string }
  | { type: "hangup"; id: string };

export function sendExtensionMessage(message: ExtensionMessage): void {
  chrome.runtime.sendMessage(message).catch(() => undefined);
}
