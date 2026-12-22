import { useApp } from "../state/app.ts";

export function Toast() {
  const { messages } = useApp();
  const message = messages.current.value;
  if (!message) return null;
  const { text, button } = message;
  return (
    <div class="toast" role="status">
      <span>{text}</span>
      {button && (
        <button
          type="button"
          class="pill"
          onClick={() => {
            messages.close();
            button.run();
          }}
        >
          {button.label}
        </button>
      )}
    </div>
  );
}
