import {
  defaultSettings,
  loadStore,
  saveStore,
  type Profile,
  type ProfileStore,
} from "../settings";
import { parseProfiles, serializeProfiles } from "./transfer";

const addButton = document.getElementById("add-profile") as HTMLButtonElement;
const profileList = document.getElementById("profile-list") as HTMLUListElement;
const emptyNotice = document.getElementById("profiles-empty") as HTMLParagraphElement;
const dialog = document.getElementById("profile-dialog") as HTMLDialogElement;
const dialogTitle = document.getElementById("dialog-title") as HTMLHeadingElement;
const form = document.getElementById("settings-form") as HTMLFormElement;
const message = document.getElementById("form-message") as HTMLParagraphElement;
const cancelButton = document.getElementById("cancel-profile") as HTMLButtonElement;
const exportButton = document.getElementById("export-profiles") as HTMLButtonElement;
const importButton = document.getElementById("import-profiles") as HTMLButtonElement;
const importInput = document.getElementById("import-file") as HTMLInputElement;
const transferMessage = document.getElementById("transfer-message") as HTMLParagraphElement;

const TEXT_FIELDS = [
  "name",
  "sipServer",
  "sipDomain",
  "sipUser",
  "sipPassword",
  "ticketzUrl",
  "ticketzApiKey",
] as const;

function field(name: string): HTMLInputElement {
  return form.elements.namedItem(name) as HTMLInputElement;
}

function showMessage(text: string, isError: boolean): void {
  message.textContent = text;
  message.classList.toggle("form-message-error", isError);
}

function parseOptionalId(raw: string): number | null | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isInteger(value) ? value : undefined;
}

function idValue(value: number | null | undefined): string {
  return value == null ? "" : String(value);
}

function readForm(): Profile | null {
  const whatsappId = parseOptionalId(field("whatsappId").value);
  const queueId = parseOptionalId(field("queueId").value);
  const userId = parseOptionalId(field("userId").value);
  if (whatsappId === undefined || queueId === undefined || userId === undefined) {
    return null;
  }

  const values = {
    ...defaultSettings,
    id: field("id").value || crypto.randomUUID(),
    name: "",
    whatsappId,
    queueId,
    userId,
  };
  for (const name of TEXT_FIELDS) {
    values[name] = field(name).value.trim();
  }
  return values;
}

function fillForm(profile: Profile | null): void {
  form.reset();
  showMessage("", false);
  dialogTitle.textContent = profile ? "Editar configuração" : "Nova configuração";
  field("id").value = profile?.id ?? "";
  for (const name of TEXT_FIELDS) {
    field(name).value = profile?.[name] ?? "";
  }
  field("whatsappId").value = idValue(profile?.whatsappId ?? null);
  field("queueId").value = idValue(profile?.queueId ?? null);
  field("userId").value = idValue(profile?.userId ?? null);
}

function openDialog(profile: Profile | null): void {
  fillForm(profile);
  dialog.showModal();
}

function profileItem(profile: Profile): HTMLLIElement {
  const item = document.createElement("li");
  item.className = "profile-item";

  const info = document.createElement("div");
  info.className = "profile-info";
  const name = document.createElement("strong");
  name.textContent = profile.name;
  const details = document.createElement("span");
  details.className = "muted";
  details.textContent = `Ramal ${profile.sipUser}@${profile.sipDomain} · ${profile.ticketzUrl}`;
  info.append(name, details);

  const editButton = document.createElement("button");
  editButton.className = "btn btn-secondary";
  editButton.type = "button";
  editButton.textContent = "Editar";
  editButton.addEventListener("click", () => openDialog(profile));

  const removeButton = document.createElement("button");
  removeButton.className = "btn btn-danger";
  removeButton.type = "button";
  removeButton.textContent = "Remover";
  removeButton.addEventListener("click", () => void removeProfile(profile));

  const actions = document.createElement("div");
  actions.className = "profile-actions";
  actions.append(editButton, removeButton);

  item.append(info, actions);
  return item;
}

function renderList(store: ProfileStore): void {
  profileList.replaceChildren(...store.profiles.map(profileItem));
  emptyNotice.hidden = store.profiles.length > 0;
}

async function refreshList(): Promise<void> {
  renderList(await loadStore());
}

async function removeProfile(profile: Profile): Promise<void> {
  if (!confirm(`Remover a configuração "${profile.name}"?`)) return;
  const store = await loadStore();
  await saveStore({ profiles: store.profiles.filter((existing) => existing.id !== profile.id) });
  await refreshList();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const profile = readForm();
  if (!profile) {
    showMessage("A conexão, a fila e o usuário devem ser números inteiros.", true);
    return;
  }

  try {
    const store = await loadStore();
    const exists = store.profiles.some((existing) => existing.id === profile.id);
    const profiles = exists
      ? store.profiles.map((existing) => (existing.id === profile.id ? profile : existing))
      : [...store.profiles, profile];
    await saveStore({ profiles });
    dialog.close();
    await refreshList();
  } catch {
    showMessage("Não foi possível salvar a configuração. Tente novamente.", true);
  }
});

function showTransferMessage(text: string, isError: boolean): void {
  transferMessage.textContent = text;
  transferMessage.classList.toggle("form-message-error", isError);
}

function downloadFile(content: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

exportButton.addEventListener("click", async () => {
  const store = await loadStore();
  if (store.profiles.length === 0) {
    showTransferMessage("Não há configurações para exportar.", true);
    return;
  }
  downloadFile(serializeProfiles(store.profiles), "srzap-configuracoes.json");
  showTransferMessage(`${store.profiles.length} configuração(ões) exportada(s).`, false);
});

importButton.addEventListener("click", () => importInput.click());

importInput.addEventListener("change", async () => {
  const file = importInput.files?.[0];
  importInput.value = "";
  if (!file) return;
  try {
    const imported = parseProfiles(await file.text());
    const store = await loadStore();
    await saveStore({ profiles: [...store.profiles, ...imported] });
    await refreshList();
    showTransferMessage(`${imported.length} configuração(ões) importada(s).`, false);
  } catch (error) {
    showTransferMessage(error instanceof Error ? error.message : "Não foi possível importar o arquivo.", true);
  }
});

addButton.addEventListener("click", () => openDialog(null));
cancelButton.addEventListener("click", () => dialog.close());

void refreshList();
