import { CallHub } from "../call/hub";
import { sendExtensionMessage, type ExtensionMessage } from "../call/protocol";

const hub = new CallHub({
  onState: (state) => sendExtensionMessage({ type: "state", state }),
  onIncomingCall: () => sendExtensionMessage({ type: "incoming-call" }),
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
  switch (message.type) {
    case "apply-profiles":
      hub.apply(message.profiles);
      break;
    case "get-state":
      hub.publish();
      break;
    case "answer":
      hub.answer(message.id);
      break;
    case "hangup":
      hub.hangup(message.id);
      break;
    case "dial":
      hub.dial(message.id, message.number);
      break;
  }
});

sendExtensionMessage({ type: "offscreen-ready" });
