import { useEffect, useState } from "preact/hooks";
import { ACROSS_ALL, INSIDE_EACH } from "../rules/places.ts";
import { useApp } from "../state/app.ts";
import { ALL_EDITS } from "../state/edit-actions.ts";
import { TEXT_SCALES } from "../state/settings.ts";
import { texts } from "../texts/texts.ts";
import { AccountButton } from "./account-button.tsx";
import { IconButton } from "./common.tsx";
import { Icon } from "./icon.tsx";
import { Logo } from "./logo.tsx";
import { SearchBox } from "./search-box.tsx";

/** Where the style sheet hides the button for duplicates, and where it holds the text at `NARROW_TEXT_SCALE` or below. */
const NARROW = "(max-width: 1000px)";
const NARROW_TEXT_SCALE = 1.1;

function useIsNarrow(): boolean {
  const [isNarrow, setIsNarrow] = useState(() => matchMedia(NARROW).matches);
  useEffect(() => {
    const query = matchMedia(NARROW);
    const follow = () => setIsNarrow(query.matches);
    follow();
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, []);
  return isNarrow;
}

export function TopBar() {
  const { right, menu, dialog, isSignedIn, showNormalPage, lists, openList, files } = useApp();
  const openDuplicates = () => {
    const isOpen = [INSIDE_EACH, ACROSS_ALL].some((id) => lists.isOpen({ kind: "duplicates", id }));
    if (!isOpen) openList({ kind: "duplicates", id: INSIDE_EACH });
  };
  return (
    <header class="topbar">
      <span class="brand">
        <Logo />
        {texts.brand}
      </span>
      <SearchBox />
      <span class="spacer" />
      <TextSize />
      {isSignedIn && <HistoryButton />}
      {isSignedIn && (
        <button
          type="button"
          class="text-button all-duplicates"
          title={texts.findAllDuplicates}
          onClick={openDuplicates}
        >
          {texts.duplicates}
        </button>
      )}
      <button
        type="button"
        class="text-button toggle-right"
        title={texts.rightColumn}
        aria-label={texts.rightColumn}
        onClick={() => {
          right.isShown.value = !right.isShown.value;
        }}
      >
        <Icon name="rightColumn" />
        <span class="words">{texts.rightColumn}</span>
      </button>
      <button
        type="button"
        class="text-button"
        title={texts.normalPageHint}
        aria-label={texts.normalPage}
        onClick={() => showNormalPage()}
      >
        <Icon name="leave" />
        <span class="words">{texts.normalPage}</span>
      </button>
      <IconButton
        icon="settings"
        label={texts.settings}
        onClick={() => {
          dialog.value = "settings";
        }}
      />
      <IconButton
        icon="more"
        label={texts.more}
        onClick={(event) =>
          menu.open(event, [
            {
              label: texts.keyboardShortcuts,
              run: () => {
                dialog.value = "keys";
              },
            },
            ...(isSignedIn && matchMedia(NARROW).matches
              ? [{ label: texts.findAllDuplicates, run: openDuplicates }]
              : []),
            ...(isSignedIn ? [{ label: texts.saveAllToFile, run: () => files.saveAll() }] : []),
          ])
        }
      />
      <AccountButton />
    </header>
  );
}

/** Opens the history; meanwhile it says what is being saved, or that something waits for the user. */
function HistoryButton() {
  const { editing, right, openDetail } = useApp();
  const stopped = editing.stoppedCount.value;
  const saving = editing.savingCount.value;
  const label = stopped ? texts.stoppedEdits(stopped) : saving ? texts.savingEdits(saving) : texts.history;
  const detail = { kind: "history", id: ALL_EDITS } as const;
  return (
    <button
      type="button"
      class={`text-button history-button ${stopped ? "needs-decision" : ""}`}
      title={texts.historyHint}
      onClick={() => (right.isShown.value && right.isOpen(detail) ? right.back() : openDetail(detail))}
    >
      {label}
    </button>
  );
}

function TextSize() {
  const { settings, messages } = useApp();
  const largest = useIsNarrow() ? NARROW_TEXT_SCALE : Math.max(...TEXT_SCALES);
  const scales = TEXT_SCALES.filter((scale) => scale <= largest);
  const step = scales.indexOf(Math.min(settings.textScale.value, largest));
  const change = (offset: number) => {
    const scale = scales[step + offset];
    if (!scale) return;
    settings.textScale.value = scale;
    messages.say(texts.textSize(Math.round(scale * 100)));
  };
  const button = (label: string, sign: string, offset: number) => (
    <button
      type="button"
      class="icon"
      title={label}
      aria-label={label}
      disabled={!scales[step + offset]}
      onClick={() => change(offset)}
    >
      {sign}
    </button>
  );
  return (
    <span class="text-size">
      {button(texts.smallerText, "A−", -1)}
      {button(texts.largerText, "A+", 1)}
    </span>
  );
}
