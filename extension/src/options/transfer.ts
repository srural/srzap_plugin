import { defaultSettings, type Profile } from "../settings";

const FORMAT = "srzap-softphone-profiles";
const FORMAT_VERSION = 1;
const TEXT_FIELDS = ["sipServer", "sipDomain", "sipUser", "sipPassword", "ticketzUrl", "ticketzApiKey"] as const;
const NUMBER_FIELDS = ["whatsappId", "queueId", "userId"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function serializeProfiles(profiles: Profile[]): string {
  const exported = profiles.map((profile) => {
    const { id: _id, ...settings } = profile;
    return settings;
  });
  return JSON.stringify({ format: FORMAT, version: FORMAT_VERSION, profiles: exported }, null, 2);
}

function toProfile(item: unknown, position: number): Profile {
  if (!isRecord(item) || typeof item.name !== "string" || !item.name.trim()) {
    throw new Error(`A configuração ${position} não tem um nome válido.`);
  }
  const profile: Profile = { ...defaultSettings, id: crypto.randomUUID(), name: item.name.trim() };
  for (const key of TEXT_FIELDS) {
    const value = item[key];
    if (value === undefined) continue;
    if (typeof value !== "string") throw new Error(`A configuração "${profile.name}" tem um campo inválido.`);
    profile[key] = value.trim();
  }
  for (const key of NUMBER_FIELDS) {
    const value = item[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== "number" || !Number.isInteger(value)) {
      throw new Error(`A configuração "${profile.name}" tem um número inválido.`);
    }
    profile[key] = value;
  }
  return profile;
}

export function parseProfiles(text: string): Profile[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("O arquivo não é um JSON válido.");
  }
  if (!isRecord(data) || data.format !== FORMAT || !Array.isArray(data.profiles)) {
    throw new Error("Este arquivo não é uma exportação de configurações do SRZAP-Extensão.");
  }
  if (data.profiles.length === 0) {
    throw new Error("O arquivo não contém nenhuma configuração.");
  }
  return data.profiles.map((item, index) => toProfile(item, index + 1));
}
