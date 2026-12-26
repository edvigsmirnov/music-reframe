import type { ComponentChildren } from "preact";
import { texts } from "../texts/texts.ts";
import { Icon, type IconName } from "./icon.tsx";

type IconButtonProps = {
  icon: IconName;
  /** Shown on hover and read out; a key in brackets at its end is only shown. */
  label: string;
  onClick: (event: MouseEvent) => void;
  isDisabled?: boolean;
  /** For a button that switches something on and off. */
  isOn?: boolean;
  /** A class of the style sheet. */
  look?: string;
};

export function IconButton({ icon, label, onClick, isDisabled, isOn, look = "" }: IconButtonProps) {
  return (
    <button
      type="button"
      class={`icon ${look} ${isOn ? "on" : ""}`}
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

export function Cover({ address, isRound = false }: { address: string | null; isRound?: boolean }) {
  const look = isRound ? "cover round" : "cover";
  return address ? (
    <img class={look} src={address} alt="" loading="lazy" decoding="async" draggable={false} />
  ) : (
    <span class={look} />
  );
}

/** Text on one line that is cut at the end; the whole text shows on hover. `look` is a class of the style sheet. */
export function Cut({ text, look = "" }: { text: string; look?: string }) {
  return (
    <span class={`cut ${look}`} title={text}>
      {text}
    </span>
  );
}

export function Empty({ children }: { children: ComponentChildren }) {
  return <div class="empty">{children}</div>;
}

/** The button beside a text about something that could not be read. */
export const TryAgain = ({ retry }: { retry: () => void }) => (
  <button type="button" class="pill" onClick={retry}>
    {texts.tryAgain}
  </button>
);

type ChoicesProps<Choice extends string> = {
  choices: readonly { choice: Choice; label: string }[];
  chosen: Choice;
  onChoose: (choice: Choice) => void;
};

/** Buttons of which one is on. */
export function Choices<Choice extends string>({ choices, chosen, onChoose }: ChoicesProps<Choice>) {
  return choices.map(({ choice, label }) => (
    <button
      key={choice}
      type="button"
      class={`pill ${choice === chosen ? "on" : ""}`}
      aria-pressed={choice === chosen}
      onClick={() => onChoose(choice)}
    >
      {label}
    </button>
  ));
}
