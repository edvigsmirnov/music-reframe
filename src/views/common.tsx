import type { ComponentChildren } from "preact";
import { Icon, type IconName } from "./icon.tsx";

type IconButtonProps = {
  icon: IconName;
  /** Shown on hover and read out; a key in brackets at its end is only shown. */
  label: string;
  onClick: (event: MouseEvent) => void;
  isDisabled?: boolean;
  /** For a button that switches something on and off. */
  isOn?: boolean;
  kind?: string;
};

export function IconButton({ icon, label, onClick, isDisabled, isOn, kind = "" }: IconButtonProps) {
  return (
    <button
      type="button"
      class={`icon ${kind} ${isOn ? "on" : ""}`}
      title={label}
      aria-label={label.replace(/ \([^)]*\)$/, "")}
      aria-pressed={isOn}
      disabled={isDisabled}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}

export function Cover({ address }: { address: string | null }) {
  return address ? (
    <img class="cover" src={address} alt="" loading="lazy" decoding="async" draggable={false} />
  ) : (
    <span class="cover" />
  );
}

/** Text on one line that is cut at the end; the whole text shows on hover. */
export function Cut({ text, kind = "" }: { text: string; kind?: string }) {
  return (
    <span class={`cut ${kind}`} title={text}>
      {text}
    </span>
  );
}

export function Empty({ children }: { children: ComponentChildren }) {
  return <div class="empty">{children}</div>;
}
