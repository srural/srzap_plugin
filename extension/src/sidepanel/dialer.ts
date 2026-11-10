import { isValidDialNumber, sendExtensionMessage, type ConnectionState } from "../call/protocol";

const section = document.getElementById("dialer") as HTMLElement;
const form = document.getElementById("dialer-form") as HTMLFormElement;
const numberInput = document.getElementById("dial-number") as HTMLInputElement;
const serverSelect = document.getElementById("dial-server") as HTMLSelectElement;
const messageEl = document.getElementById("dial-message") as HTMLParagraphElement;

function showMessage(text: string): void {
  messageEl.textContent = text;
  messageEl.hidden = !text;
}

function serverOption(connection: ConnectionState): HTMLOptionElement {
  const option = document.createElement("option");
  option.value = connection.id;
  option.textContent = connection.registered ? connection.name : `${connection.name} (não registrado)`;
  return option;
}

let renderedServers = "";

export function renderDialer(connections: ConnectionState[]): void {
  section.hidden = connections.length === 0;
  const key = JSON.stringify(connections.map((connection) => [connection.id, connection.name, connection.registered]));
  if (key === renderedServers) return;
  renderedServers = key;
  const previous = serverSelect.value;
  serverSelect.replaceChildren(...connections.map(serverOption));
  if (connections.some((connection) => connection.id === previous)) serverSelect.value = previous;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const number = numberInput.value.trim();
  if (!isValidDialNumber(number)) {
    showMessage("Digite um número válido, com pelo menos 2 dígitos.");
    return;
  }
  if (!serverSelect.value) {
    showMessage("Escolha o servidor SIP de origem.");
    return;
  }
  showMessage("");
  sendExtensionMessage({ type: "dial", id: serverSelect.value, number });
  numberInput.value = "";
});
