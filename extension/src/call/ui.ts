import type { CallPhase } from "./protocol";

export function callStateLabel(phase: CallPhase): string {
  if (phase === "ringing") return "Chamada recebida";
  if (phase === "dialing") return "Discando";
  return "Em ligação";
}

export function renderTicketLine(element: HTMLElement, text: string, url: string): void {
  element.textContent = "";
  if (!url) {
    element.textContent = text;
    return;
  }
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = text;
  element.append(link);
}
