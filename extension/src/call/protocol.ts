import type { Profile } from "../settings";

export type CallPhase = "idle" | "ringing" | "dialing" | "active";

export interface ConnectionState {
  id: string;
  name: string;
  registered: boolean;
  statusText: string;
  phase: CallPhase;
  caller: string;
  callerName: string;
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
  | { type: "hangup"; id: string }
  | { type: "dial"; id: string; number: string };

const DIAL_NUMBER_PATTERN = /^\+?[\d*#]{2,32}$/;

export function isValidDialNumber(value: string): boolean {
  return DIAL_NUMBER_PATTERN.test(value);
}

export function sendExtensionMessage(message: ExtensionMessage): void {
  chrome.runtime.sendMessage(message).catch(() => undefined);
}
