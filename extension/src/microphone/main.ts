const button = document.getElementById("mic-request") as HTMLButtonElement;
const statusText = document.getElementById("mic-status") as HTMLParagraphElement;

function showStatus(text: string, isError: boolean): void {
  statusText.textContent = text;
  statusText.classList.toggle("form-message-error", isError);
}

function describeMicError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") {
      return error.message.includes("dismissed")
        ? "A janela de permissão foi fechada sem ser aceita. Clique em \"Permitir microfone\" de novo e escolha \"Permitir\"."
        : "O microfone está bloqueado para esta extensão. Libere-o no cadeado ao lado do endereço ou nas configurações do Chrome.";
    }
    if (error.name === "NotFoundError") {
      return "Nenhum microfone foi encontrado neste computador.";
    }
  }
  return "Não foi possível acessar o microfone. Tente novamente.";
}

button.addEventListener("click", async () => {
  button.disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    showStatus("Microfone liberado. Você já pode fechar esta aba e atender ligações.", false);
  } catch (error) {
    showStatus(describeMicError(error), true);
  } finally {
    button.disabled = false;
  }
});
