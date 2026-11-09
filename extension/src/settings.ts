const PROFILES_KEY = "profiles";
const LEGACY_SETTINGS_KEY = "settings";

export interface Settings {
  sipServer: string;
  sipDomain: string;
  sipUser: string;
  sipPassword: string;
  ticketzUrl: string;
  ticketzApiKey: string;
  whatsappId: number | null;
  queueId: number | null;
  userId: number | null;
}

export interface Profile extends Settings {
  id: string;
  name: string;
}

export interface ProfileStore {
  profiles: Profile[];
  activeId: string | null;
}

export const defaultSettings: Settings = {
  sipServer: "",
  sipDomain: "",
  sipUser: "",
  sipPassword: "",
  ticketzUrl: "",
  ticketzApiKey: "",
  whatsappId: null,
  queueId: null,
  userId: null,
};

export async function loadStore(): Promise<ProfileStore> {
  const stored = await chrome.storage.local.get([PROFILES_KEY, LEGACY_SETTINGS_KEY]);
  const store = stored[PROFILES_KEY] as ProfileStore | undefined;
  if (store) return store;

  const legacy = stored[LEGACY_SETTINGS_KEY] as Partial<Settings> | undefined;
  if (!legacy) return { profiles: [], activeId: null };

  const profile: Profile = { ...defaultSettings, ...legacy, id: crypto.randomUUID(), name: "Principal" };
  const migrated = buildStore([profile], profile.id);
  await saveStore(migrated);
  await chrome.storage.local.remove(LEGACY_SETTINGS_KEY);
  return migrated;
}

export async function saveStore(store: ProfileStore): Promise<void> {
  await chrome.storage.local.set({ [PROFILES_KEY]: store });
}

export function buildStore(profiles: Profile[], preferredId: string | null): ProfileStore {
  const activeId = profiles.some((profile) => profile.id === preferredId) ? preferredId : (profiles[0]?.id ?? null);
  return { profiles, activeId };
}

export function findActiveProfile(store: ProfileStore): Profile | null {
  return store.profiles.find((profile) => profile.id === store.activeId) ?? null;
}

export function isSipConfigured(settings: Settings): boolean {
  return Boolean(settings.sipServer && settings.sipDomain && settings.sipUser && settings.sipPassword);
}

export function isTicketzConfigured(settings: Settings): boolean {
  return Boolean(
    settings.ticketzUrl && settings.ticketzApiKey && settings.whatsappId,
  );
}

export { PROFILES_KEY };
