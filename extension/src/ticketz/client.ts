import type { Settings } from "../settings";

export interface TicketzContact {
  id: number;
  name: string;
  number: string;
}

export interface TicketzTicket {
  id: number;
  status: string;
  contactId: number;
}

const ACTIVE_STATUSES = ["open", "pending"];

export class TicketzClient {
  constructor(private readonly settings: Settings) {}

  get baseUrl(): string {
    return this.settings.ticketzUrl.replace(/\/+$/, "");
  }

  private get apiUrl(): string {
    return `${this.baseUrl}/backend`;
  }

  async findContactByNumber(number: string): Promise<TicketzContact | null> {
    const data = await this.request<{ contacts: TicketzContact[] }>(
      `/contacts?searchParam=${encodeURIComponent(number)}`,
    );
    return data.contacts.find((contact) => digitsOnly(contact.number) === number) ?? null;
  }

  createContact(number: string): Promise<TicketzContact> {
    return this.request<TicketzContact>("/contacts", {
      method: "POST",
      body: JSON.stringify({ name: number, number }),
    });
  }

  async findActiveTicket(contactId: number): Promise<TicketzTicket | null> {
    const data = await this.request<{ tickets: TicketzTicket[] }>(
      `/tickets?contactId=${contactId}&showAll=true`,
    );
    return data.tickets.find((ticket) => ACTIVE_STATUSES.includes(ticket.status)) ?? null;
  }

  createTicket(
    contactId: number,
    defaults: { whatsappId: number; queueId: number | null; userId: number | null },
  ): Promise<TicketzTicket> {
    return this.request<TicketzTicket>("/tickets", {
      method: "POST",
      body: JSON.stringify({ contactId, ...defaults, status: "pending" }),
    });
  }

  addInternalNote(ticketId: number, body: string): Promise<null> {
    return this.request(`/messages/${ticketId}`, {
      method: "POST",
      body: JSON.stringify({ body, fromMe: true, internal: true, read: true }),
    });
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${this.apiUrl}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.settings.ticketzApiKey}`,
      },
    });

    if (response.status === 401 || response.status === 403) {
      throw new Error("O Ticketz recusou a chave de API. Confira a chave nas configurações.");
    }
    if (!response.ok) {
      throw new Error(`O Ticketz respondeu com erro ${response.status}.`);
    }
    const text = await response.text();
    return (text ? JSON.parse(text) : null) as T;
  }
}

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

export function toInternationalNumber(value: string): string {
  const digits = digitsOnly(value);
  if (/^55\d{10,11}$/.test(digits)) return digits;
  if (/^\d{10,11}$/.test(digits)) return `55${digits}`;
  throw new Error(`Número inválido para registro: ${value || "vazio"}.`);
}
