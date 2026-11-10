import type { Settings } from "../settings";
import { TicketzClient, digitsOnly, toInternationalNumber, type TicketzContact } from "./client";

export interface RegisteredCall {
  ticketId: number;
  ticketUrl: string;
  number: string;
  reusedTicket: boolean;
}

function clockTime(date: Date): string {
  return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function isInternalExtension(callerId: string): boolean {
  return /^\d{1,4}$/.test(callerId.trim());
}

export async function registerIncomingCall(
  settings: Settings,
  callerId: string,
): Promise<RegisteredCall> {
  if (settings.whatsappId === null) {
    throw new Error("Defina a conexão do Ticketz nas configurações.");
  }

  const number = toInternationalNumber(digitsOnly(callerId));
  const client = new TicketzClient(settings);
  const contact = (await client.findContactByNumber(number)) ?? (await createContactFor(client, number));
  const existing = await client.findActiveTicket(contact.id);
  const ticket =
    existing ??
    (await client.createTicket(contact.id, {
      whatsappId: settings.whatsappId,
      queueId: settings.queueId,
      userId: settings.userId,
    }));

  return {
    ticketId: ticket.id,
    ticketUrl: `${client.baseUrl}/tickets/${ticket.id}`,
    number,
    reusedTicket: existing !== null,
  };
}

async function createContactFor(client: TicketzClient, number: string): Promise<TicketzContact> {
  try {
    return await client.createContact(number);
  } catch {
    throw new Error(
      `O Ticketz não conseguiu criar o contato do número ${number} (erro interno do Ticketz). Crie o contato manualmente no Ticketz para registrar esta ligação.`,
    );
  }
}

export async function findCallerName(settings: Settings, callerId: string): Promise<string> {
  const number = toInternationalNumber(digitsOnly(callerId));
  const contact = await new TicketzClient(settings).findContactByNumber(number);
  const name = contact?.name.trim() ?? "";
  return digitsOnly(name) === digitsOnly(number) ? "" : name;
}

export async function addCallNote(settings: Settings, record: RegisteredCall, note: string): Promise<void> {
  await new TicketzClient(settings).addInternalNote(record.ticketId, note);
}

export function callAnsweredNote(answeredAt: Date): string {
  return `*Ligação atendida*\n\nHora: ${clockTime(answeredAt)}`;
}

export function callEndedNote(answeredAt: Date, endedAt: Date): string {
  const seconds = Math.round((endedAt.getTime() - answeredAt.getTime()) / 1000);
  return `*Ligação encerrada*\n\nHora: ${clockTime(endedAt)}\nDuração: ${formatDuration(seconds)}`;
}
