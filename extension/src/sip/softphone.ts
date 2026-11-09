import {
  Invitation,
  Registerer,
  RegistererState,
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

export class Softphone {
  private ua: UserAgent | null = null;
  private registerer: Registerer | null = null;
  private call: Invitation | null = null;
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
    await this.call?.accept({
      sessionDescriptionHandlerOptions: { constraints: { audio: true, video: false } },
    });
  }

  async hangup(): Promise<void> {
    const call = this.call;
    if (!call) return;
    if (call.state === SessionState.Established) {
      await call.bye();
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
    invitation.stateChange.addListener((state) => {
      if (state === SessionState.Established) {
        this.attachRemoteAudio(invitation);
        this.handlers.onCallActive();
      } else if (state === SessionState.Terminated) {
        this.clearCall();
        this.handlers.onCallEnded();
      }
    });
    this.handlers.onIncomingCall(invitation.remoteIdentity.uri.user ?? "");
  }

  private attachRemoteAudio(invitation: Invitation): void {
    const handler = invitation.sessionDescriptionHandler as Web.SessionDescriptionHandler | undefined;
    if (!handler) return;
    this.audio.srcObject = handler.remoteMediaStream;
    void this.audio.play();
  }

  private clearCall(): void {
    this.call = null;
    this.audio.srcObject = null;
  }
}
