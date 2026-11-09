import { isSipConfigured, isTicketzConfigured, type Profile } from "../settings";
import { Softphone } from "../sip/softphone";
import {
  addCallNote,
  callAnsweredNote,
  callEndedNote,
  isInternalExtension,
  registerIncomingCall,
  type RegisteredCall,
} from "../ticketz/call-sync";
import { digitsOnly } from "../ticketz/client";

type CallPhase = "idle" | "ringing" | "active";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Erro inesperado.";
}

export class Connection {
  readonly element: HTMLLIElement;
  private readonly nameEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly callSection: HTMLElement;
  private readonly callStateEl: HTMLElement;
  private readonly callerEl: HTMLElement;
  private readonly ticketLineEl: HTMLElement;
  private readonly answerBtn: HTMLButtonElement;
  private readonly hangupBtn: HTMLButtonElement;
  private readonly errorEl: HTMLElement;

  private softphone: Softphone | null = null;
  private phase: CallPhase = "idle";
  private currentRecord: Promise<RegisteredCall | null> = Promise.resolve(null);
  private answeredAt: Date | null = null;
  private currentCallerId = "";

  constructor(
    template: HTMLTemplateElement,
    private readonly onRecord: (record: RegisteredCall, connectionName: string) => void,
  ) {
    const fragment = template.content.cloneNode(true) as DocumentFragment;
    this.element = fragment.firstElementChild as HTMLLIElement;
    const find = <T extends HTMLElement>(selector: string) => this.element.querySelector(selector) as T;
    this.nameEl = find(".connection-name");
    this.statusEl = find(".connection-status");
    this.callSection = find(".connection-call");
    this.callStateEl = find(".call-state");
    this.callerEl = find(".caller");
    this.ticketLineEl = find(".ticket-line");
    this.answerBtn = find<HTMLButtonElement>(".answer-btn");
    this.hangupBtn = find<HTMLButtonElement>(".hangup-btn");
    this.errorEl = find(".error-box");

    this.answerBtn.addEventListener("click", () => {
      this.clearError();
      this.answerBtn.disabled = true;
      this.answerBtn.textContent = "Atendendo...";
      this.softphone
        ?.answer()
        .catch((error: unknown) => this.showError(errorMessage(error)))
        .finally(() => {
          this.answerBtn.disabled = false;
          this.answerBtn.textContent = "Atender";
        });
    });

    this.hangupBtn.addEventListener("click", () => {
      this.softphone?.hangup().catch((error: unknown) => this.showError(errorMessage(error)));
    });

    this.renderCall();
  }

  async configure(profile: Profile): Promise<void> {
    await this.stop();
    this.nameEl.textContent = profile.name;
    this.resetCall();

    if (!isSipConfigured(profile)) {
      this.setStatus(false, "Não configurado");
      return;
    }

    const softphone = new Softphone(profile, {
      onRegistrationChange: (registered, detail) => this.setStatus(registered, detail),
      onIncomingCall: (callerId) => this.handleIncomingCall(callerId),
      onCallActive: () => this.handleCallActive(profile),
      onCallEnded: () => this.handleCallEnded(profile),
    });
    this.softphone = softphone;
    try {
      await softphone.start();
    } catch (error) {
      this.setStatus(false, "Falha na conexão");
      this.showError(errorMessage(error));
    }
  }

  async stop(): Promise<void> {
    await this.softphone?.stop();
    this.softphone = null;
  }

  private setStatus(registered: boolean, detail: string): void {
    this.statusEl.textContent = detail;
    this.statusEl.classList.toggle("pill-ok", registered);
  }

  private showError(message: string): void {
    this.errorEl.textContent = message;
    this.errorEl.hidden = false;
  }

  private clearError(): void {
    this.errorEl.hidden = true;
    this.errorEl.textContent = "";
  }

  private showTicketLine(text: string, url?: string): void {
    this.ticketLineEl.textContent = "";
    if (!url) {
      this.ticketLineEl.textContent = text;
      return;
    }
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = text;
    this.ticketLineEl.append(link);
  }

  private renderCall(): void {
    this.callSection.hidden = this.phase === "idle";
    this.answerBtn.hidden = this.phase !== "ringing";
    this.hangupBtn.hidden = this.phase === "idle";
    this.hangupBtn.textContent = this.phase === "ringing" ? "Recusar" : "Desligar";
    this.callStateEl.textContent = this.phase === "ringing" ? "Chamada recebida" : "Em ligação";
    if (this.phase === "idle") {
      this.ticketLineEl.textContent = "";
    }
  }

  private resetCall(): void {
    this.phase = "idle";
    this.answeredAt = null;
    this.currentRecord = Promise.resolve(null);
    this.renderCall();
  }

  private handleIncomingCall(callerId: string): void {
    this.clearError();
    this.phase = "ringing";
    this.currentCallerId = callerId;
    this.callerEl.textContent = digitsOnly(callerId) || "Número desconhecido";
    this.answeredAt = null;
    this.currentRecord = Promise.resolve(null);
    this.renderCall();
  }

  private handleCallActive(profile: Profile): void {
    const answeredAt = new Date();
    this.phase = "active";
    this.answeredAt = answeredAt;
    this.renderCall();
    this.currentRecord = this.registerCallInTicketz(profile, this.currentCallerId);
    void this.logCallNote(profile, callAnsweredNote(answeredAt));
  }

  private handleCallEnded(profile: Profile): void {
    const answeredAt = this.answeredAt;
    this.phase = "idle";
    this.renderCall();
    if (answeredAt) void this.logCallNote(profile, callEndedNote(answeredAt, new Date()));
    this.answeredAt = null;
  }

  private async registerCallInTicketz(profile: Profile, callerId: string): Promise<RegisteredCall | null> {
    if (isInternalExtension(callerId)) {
      this.showTicketLine("Ramal interno: a ligação não foi registrada.");
      return null;
    }

    if (!isTicketzConfigured(profile)) {
      this.showTicketLine("Ticketz não configurado: a ligação não foi registrada.");
      return null;
    }

    this.showTicketLine("Registrando ligação no Ticketz...");
    try {
      const record = await registerIncomingCall(profile, callerId);
      this.showTicketLine(
        record.reusedTicket ? "Ligação adicionada ao ticket existente" : "Novo ticket criado para a ligação",
        record.ticketUrl,
      );
      this.onRecord(record, profile.name);
      return record;
    } catch (error) {
      this.showTicketLine("Não foi possível registrar a ligação no Ticketz.");
      this.showError(errorMessage(error));
      return null;
    }
  }

  private async logCallNote(profile: Profile, note: string): Promise<void> {
    const record = await this.currentRecord;
    if (!record) return;
    try {
      await addCallNote(profile, record, note);
    } catch (error) {
      this.showError(errorMessage(error));
    }
  }
}
