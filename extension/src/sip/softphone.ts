import {
  Invitation,
  Inviter,
  Registerer,
  RegistererState,
  Session,
  SessionState,
  UserAgent,
  Web,
} from "sip.js";
import type { Settings } from "../settings";

export interface SoftphoneHandlers {
  onRegistrationChange: (registered: boolean, detail: string) => void;
  onIncomingCall: (callerId: string) => void;
  onCallActive: () => void;
  onCallEnded: () => void;
}

const AUDIO_OPTIONS = {
  sessionDescriptionHandlerOptions: { constraints: { audio: true, video: false } },
};

export class Softphone {
  private ua: UserAgent | null = null;
  private registerer: Registerer | null = null;
  private call: Invitation | Inviter | null = null;
  private readonly audio = new Audio();

  constructor(
    private readonly settings: Settings,
    private readonly handlers: SoftphoneHandlers,
  ) {}

  async start(): Promise<void> {
    const uri = UserAgent.makeURI(`sip:${this.settings.sipUser}@${this.settings.sipDomain}`);
    if (!uri) {
      throw new Error("Usuário ou domínio SIP inválido.");
    }

    const ua = new UserAgent({
      uri,
      transportOptions: { server: this.settings.sipServer },
      authorizationUsername: this.settings.sipUser,
      authorizationPassword: this.settings.sipPassword,
      delegate: {
        onInvite: (invitation) => this.handleInvite(invitation),
        onDisconnect: () => this.handlers.onRegistrationChange(false, "Sem conexão com o servidor SIP"),
      },
    });
    const registerer = new Registerer(ua);
    registerer.stateChange.addListener((state) => {
      if (state === RegistererState.Registered) {
        this.handlers.onRegistrationChange(true, "Ramal registrado");
      } else if (state === RegistererState.Unregistered) {
        this.handlers.onRegistrationChange(false, "Ramal não registrado");
      }
    });

    this.ua = ua;
    this.registerer = registerer;
    this.handlers.onRegistrationChange(false, "Conectando...");
    await ua.start();
    await registerer.register();
  }

  async stop(): Promise<void> {
    await this.hangup().catch(() => undefined);
    await this.registerer?.unregister().catch(() => undefined);
    await this.ua?.stop();
    this.ua = null;
    this.registerer = null;
  }

  async answer(): Promise<void> {
    if (this.call instanceof Invitation) {
      await this.call.accept(AUDIO_OPTIONS);
    }
  }

  async dial(number: string): Promise<void> {
    const ua = this.ua;
    if (!ua) throw new Error("O ramal não está conectado.");
    if (this.call) throw new Error("Já existe uma ligação em andamento neste ramal.");
    const target = UserAgent.makeURI(`sip:${number}@${this.settings.sipDomain}`);
    if (!target) throw new Error("Número inválido.");

    const inviter = new Inviter(ua, target, AUDIO_OPTIONS);
    this.call = inviter;
    this.watchCall(inviter);
    try {
      await inviter.invite();
    } catch (error) {
      if (this.call === inviter) this.clearCall();
      throw error;
    }
  }

  async hangup(): Promise<void> {
    const call = this.call;
    if (!call) return;
    if (call.state === SessionState.Established) {
      await call.bye();
    } else if (call instanceof Inviter) {
      await call.cancel();
    } else {
      await call.reject();
    }
  }

  private handleInvite(invitation: Invitation): void {
    if (this.call) {
      void invitation.reject();
      return;
    }

    this.call = invitation;
    this.watchCall(invitation);
    this.handlers.onIncomingCall(invitation.remoteIdentity.uri.user ?? "");
  }

  private watchCall(session: Invitation | Inviter): void {
    session.stateChange.addListener((state) => {
      if (state === SessionState.Established) {
        this.attachRemoteAudio(session);
        this.handlers.onCallActive();
      } else if (state === SessionState.Terminated) {
        this.clearCall();
        this.handlers.onCallEnded();
      }
    });
  }

  private attachRemoteAudio(session: Session): void {
    const handler = session.sessionDescriptionHandler as Web.SessionDescriptionHandler | undefined;
    if (!handler) return;
    this.audio.srcObject = handler.remoteMediaStream;
    void this.audio.play();
  }

  private clearCall(): void {
    this.call = null;
    this.audio.srcObject = null;
  }
}
