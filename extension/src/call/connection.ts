import { isSipConfigured, isTicketzConfigured, type Profile } from "../settings";
import { Softphone } from "../sip/softphone";
import {
  addCallNote,
  callAnsweredNote,
  callEndedNote,
  findCallerName,
  isInternalExtension,
  registerIncomingCall,
  type RegisteredCall,
} from "../ticketz/call-sync";
import { digitsOnly } from "../ticketz/client";
import { isValidDialNumber, type ConnectionState } from "./protocol";

export interface ConnectionHandlers {
  onChange: () => void;
  onRecord: (record: RegisteredCall, connectionName: string) => void;
  onIncomingCall: () => void;
}

const IDLE_CALL = {
  phase: "idle",
  caller: "",
  callerName: "",
  ticketText: "",
  ticketUrl: "",
  error: "",
  answering: false,
} as const;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Erro inesperado.";
}

export class Connection {
  private state: ConnectionState;
  private softphone: Softphone | null = null;
  private currentRecord: Promise<RegisteredCall | null> = Promise.resolve(null);
  private answeredAt: Date | null = null;
  private currentCallerId = "";
  private outgoing = false;

  constructor(
    id: string,
    private readonly handlers: ConnectionHandlers,
  ) {
    this.state = { id, name: "", registered: false, statusText: "Carregando...", ...IDLE_CALL };
  }

  get snapshot(): ConnectionState {
    return { ...this.state };
  }

  async configure(profile: Profile): Promise<void> {
    this.patch({ name: profile.name });
    await this.stop();
    this.patch({ ...IDLE_CALL });
    this.answeredAt = null;
    this.outgoing = false;
    this.currentRecord = Promise.resolve(null);

    if (!isSipConfigured(profile)) {
      this.patch({ registered: false, statusText: "Não configurado" });
      return;
    }

    const softphone = new Softphone(profile, {
      onRegistrationChange: (registered, detail) => this.patch({ registered, statusText: detail }),
      onIncomingCall: (callerId) => this.handleIncomingCall(callerId, profile),
      onCallActive: () => this.handleCallActive(profile),
      onCallEnded: () => this.handleCallEnded(profile),
    });
    this.softphone = softphone;
    try {
      await softphone.start();
    } catch (error) {
      this.patch({ registered: false, statusText: "Falha na conexão", error: errorMessage(error) });
    }
  }

  async stop(): Promise<void> {
    await this.softphone?.stop();
    this.softphone = null;
  }

  answer(): void {
    if (!this.softphone) return;
    this.patch({ error: "", answering: true });
    this.softphone
      .answer()
      .catch((error: unknown) => this.patch({ error: errorMessage(error) }))
      .finally(() => this.patch({ answering: false }));
  }

  hangup(): void {
    this.softphone?.hangup().catch((error: unknown) => this.patch({ error: errorMessage(error) }));
  }

  dial(number: string): void {
    if (!this.softphone || !this.state.registered) {
      this.patch({ error: "Este servidor SIP ainda não está registrado." });
      return;
    }
    if (this.state.phase !== "idle") {
      this.patch({ error: "Este ramal já está em uma ligação." });
      return;
    }
    if (!isValidDialNumber(number)) {
      this.patch({ error: "Digite um número válido." });
      return;
    }

    this.outgoing = true;
    this.patch({ error: "", phase: "dialing", caller: number, callerName: "" });
    this.softphone.dial(number).catch((error: unknown) => {
      this.outgoing = false;
      this.patch({ phase: "idle", error: errorMessage(error) });
    });
  }

  private patch(changes: Partial<ConnectionState>): void {
    this.state = { ...this.state, ...changes };
    this.handlers.onChange();
  }

  private showTicket(text: string, url = ""): void {
    this.patch({ ticketText: text, ticketUrl: url });
  }

  private handleIncomingCall(callerId: string, profile: Profile): void {
    this.currentCallerId = callerId;
    this.answeredAt = null;
    this.outgoing = false;
    this.currentRecord = Promise.resolve(null);
    this.patch({
      phase: "ringing",
      caller: digitsOnly(callerId) || "Número desconhecido",
      callerName: "",
      error: "",
    });
    this.handlers.onIncomingCall();
    void this.lookupCallerName(profile, callerId);
  }

  private async lookupCallerName(profile: Profile, callerId: string): Promise<void> {
    if (isInternalExtension(callerId) || !isTicketzConfigured(profile)) return;
    try {
      const name = await findCallerName(profile, callerId);
      if (!this.outgoing && this.currentCallerId === callerId && this.state.phase !== "idle") {
        this.patch({ callerName: name });
      }
    } catch (error) {
      console.warn("Não foi possível buscar o contato no SRZAP.", error);
    }
  }

  private handleCallActive(profile: Profile): void {
    const answeredAt = new Date();
    this.answeredAt = answeredAt;
    this.patch({ phase: "active" });
    if (this.outgoing) return;
    this.currentRecord = this.registerCallInTicketz(profile, this.currentCallerId);
    void this.logCallNote(profile, callAnsweredNote(answeredAt));
  }

  private handleCallEnded(profile: Profile): void {
    const endedNoteStart = this.outgoing ? null : this.answeredAt;
    this.answeredAt = null;
    this.outgoing = false;
    this.patch({ phase: "idle", ticketText: "", ticketUrl: "" });
    if (endedNoteStart) void this.logCallNote(profile, callEndedNote(endedNoteStart, new Date()));
  }

  private async registerCallInTicketz(profile: Profile, callerId: string): Promise<RegisteredCall | null> {
    if (isInternalExtension(callerId)) {
      this.showTicket("Ramal interno: a ligação não foi registrada.");
      return null;
    }

    if (!isTicketzConfigured(profile)) {
      this.showTicket("Ticketz não configurado: a ligação não foi registrada.");
      return null;
    }

    this.showTicket("Registrando ligação no Ticketz...");
    try {
      const record = await registerIncomingCall(profile, callerId);
      this.showTicket(
        record.reusedTicket ? "Ligação adicionada ao ticket existente" : "Novo ticket criado para a ligação",
        record.ticketUrl,
      );
      this.handlers.onRecord(record, profile.name);
      return record;
    } catch (error) {
      this.showTicket("Não foi possível registrar a ligação no Ticketz.");
      this.patch({ error: errorMessage(error) });
      return null;
    }
  }

  private async logCallNote(profile: Profile, note: string): Promise<void> {
    const record = await this.currentRecord;
    if (!record) return;
    try {
      await addCallNote(profile, record, note);
    } catch (error) {
      this.patch({ error: errorMessage(error) });
    }
  }
}
