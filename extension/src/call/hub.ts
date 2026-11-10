import type { RegisteredCall } from "../ticketz/call-sync";
import type { Profile } from "../settings";
import { Connection } from "./connection";
import type { HistoryItem, HubState } from "./protocol";

const HISTORY_LIMIT = 20;

export interface HubHandlers {
  onState: (state: HubState) => void;
  onIncomingCall: () => void;
}

export class CallHub {
  private connections: Connection[] = [];
  private readonly byId = new Map<string, Connection>();
  private readonly configs = new Map<string, string>();
  private history: HistoryItem[] = [];
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly handlers: HubHandlers) {}

  apply(profiles: Profile[]): void {
    this.queue = this.queue
      .then(() => this.applyProfiles(profiles))
      .catch((error: unknown) => console.error("Falha ao atualizar as conexões", error));
  }

  publish(): void {
    this.handlers.onState({ connections: this.connections.map((c) => c.snapshot), history: this.history });
  }

  answer(id: string): void {
    this.byId.get(id)?.answer();
  }

  hangup(id: string): void {
    this.byId.get(id)?.hangup();
  }

  dial(id: string, number: string): void {
    this.byId.get(id)?.dial(number);
  }

  private async applyProfiles(profiles: Profile[]): Promise<void> {
    const ids = new Set(profiles.map((profile) => profile.id));
    const removed = [...this.byId].filter(([id]) => !ids.has(id));
    await Promise.all(
      removed.map(([id, connection]) => {
        this.byId.delete(id);
        this.configs.delete(id);
        return connection.stop();
      }),
    );

    const starts: Promise<void>[] = [];
    this.connections = profiles.map((profile) => {
      let connection = this.byId.get(profile.id);
      if (!connection) {
        connection = new Connection(profile.id, {
          onChange: () => this.publish(),
          onRecord: (record, name) => this.addHistory(record, name),
          onIncomingCall: () => this.handlers.onIncomingCall(),
        });
        this.byId.set(profile.id, connection);
      }
      const snapshot = JSON.stringify(profile);
      if (this.configs.get(profile.id) !== snapshot) {
        this.configs.set(profile.id, snapshot);
        starts.push(connection.configure(profile));
      }
      return connection;
    });
    this.publish();
    await Promise.all(starts);
  }

  private addHistory(record: RegisteredCall, connectionName: string): void {
    const entry: HistoryItem = { number: record.number, connectionName, time: new Date().toISOString() };
    this.history = [entry, ...this.history].slice(0, HISTORY_LIMIT);
    this.publish();
  }
}
