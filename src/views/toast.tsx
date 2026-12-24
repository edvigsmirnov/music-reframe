import { useApp } from "../state/app.ts";

export function Toast() {
  const { messages } = useApp();
  const message = messages.current.value;
  if (!message) return null;
  const { text, buttons } = message;
  return (
    <div class="toast" role="status">
      <span>{text}</span>
      {buttons.map((button) => (
        <button
          key={button.label}
          type="button"
          class="pill"
          onClick={() => {
            messages.close();
            button.run();
          }}
        >
          {button.label}
        </button>
      ))}
    </div>
  );
}
