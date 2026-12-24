import { useSignal } from "@preact/signals";
import { useLayoutEffect, useRef } from "preact/hooks";
import { useApp } from "../state/app.ts";
import type { Naming } from "../state/menu.ts";
import { MAX_TITLE_LETTERS } from "../youtube/edits.ts";

/** Asks for the name of a playlist in the menu; Enter takes it. */
export function NameField({ naming: { heading, value, confirmLabel, confirm } }: { naming: Naming }) {
  const { menu } = useApp();
  const typed = useSignal(value);
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => input.current?.select(), []);
  const name = typed.value.trim();
  return (
    <form
      class="picker"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name) return;
        menu.close();
        confirm(name);
      }}
    >
      <div class="menu-label">{heading}</div>
      <div class="name-field">
        <input
          type="text"
          ref={input}
          aria-label={heading}
          maxLength={MAX_TITLE_LETTERS}
          value={typed.value}
          onInput={(event) => {
            typed.value = event.currentTarget.value;
          }}
        />
        <button type="submit" class="pill main" disabled={!name}>
          {confirmLabel}
        </button>
      </div>
    </form>
  );
}
