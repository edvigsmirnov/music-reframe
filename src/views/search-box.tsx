import { useApp } from "../state/app.ts";
import type { Suggestion } from "../state/search-field.ts";
import { texts } from "../texts/texts.ts";
import type { Found } from "../youtube/types.ts";
import { Cover, Cut } from "./common.tsx";
import { Icon } from "./icon.tsx";
import { namesOf } from "./links.tsx";

/** The search field. Its keys come from state/keys.ts, only Enter through the form. */
export function SearchBox() {
  const { searchField } = useApp();
  const { typed, isOpen, marked, suggestions } = searchField;
  const isListShown = isOpen.value && suggestions.value.length > 0;
  return (
    <form
      class="search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const chosen = suggestions.value[marked.value];
        if (searchField.confirm()) leave(event.currentTarget, chosen);
      }}
    >
      <input
        type="search"
        // biome-ignore lint/a11y/noRedundantRoles: without a <datalist> the field is no combobox by itself.
        role="combobox"
        // The types ask for the attribute with this role.
        list={undefined}
        placeholder={texts.search}
        aria-label={texts.search}
        aria-expanded={isListShown}
        aria-controls="suggestions"
        aria-activedescendant={marked.value < 0 ? undefined : `suggestion-${marked.value}`}
        value={typed.value}
        onInput={(event) => searchField.type(event.currentTarget.value)}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={() => searchField.close()}
      />
      {isListShown && (
        <div class="suggestions" id="suggestions" role="listbox" aria-label={texts.suggestions}>
          {suggestions.value.map((suggestion, index) => (
            <div
              key={index}
              id={`suggestion-${index}`}
              class={`suggestion ${index === marked.value ? "marked" : ""}`}
              role="option"
              tabIndex={-1}
              aria-selected={index === marked.value}
              // Pressing the mouse would take the focus from the field, which closes the list before the click arrives.
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                const form = event.currentTarget.closest("form");
                searchField.choose(suggestion);
                if (form) leave(form, suggestion);
              }}
            >
              <SuggestionLine suggestion={suggestion} />
            </div>
          ))}
        </div>
      )}
    </form>
  );
}

/** Playlists open in the middle and songs play; artists, albums and the results for a phrase open on the right. */
function opensOnRight(chosen: Suggestion | undefined): boolean {
  if (chosen?.kind === "own playlist") return false;
  return chosen?.kind !== "result" || chosen.found.kind === "artist" || chosen.found.kind === "album";
}

/** The arrow keys go on in what the search opened, and Space plays and pauses again. */
function leave(form: HTMLFormElement, chosen: Suggestion | undefined) {
  form.querySelector("input")?.blur();
  if (!opensOnRight(chosen)) return;
  const screen = form.getRootNode() as ShadowRoot;
  requestAnimationFrame(() => screen.querySelector<HTMLElement>(".details .section-body")?.focus());
}

function SuggestionLine({ suggestion }: { suggestion: Suggestion }) {
  if (suggestion.kind === "phrase") return <Cut text={suggestion.phrase} look="phrase" />;
  if (suggestion.kind === "own playlist") {
    const { title, cover } = suggestion.playlist;
    return <Line cover={cover} title={title} facts={texts.kinds.playlist} />;
  }
  return <Line {...lineOf(suggestion.found)} />;
}

function lineOf(found: Found): LineProps {
  if ("song" in found) {
    const { title, cover, artists } = found.song;
    return { title, cover, facts: namesOf(artists), plays: true };
  }
  if (found.kind === "album") {
    const { title, cover, kind, artists } = found.album;
    return { title, cover, facts: [kind ?? texts.kinds.album, namesOf(artists)].filter(Boolean).join(" · ") };
  }
  return {
    title: found.item.name,
    cover: found.item.cover,
    facts: texts.kinds[found.kind],
    isRound: found.kind === "artist",
  };
}

type LineProps = { title: string; cover: string | null; facts: string; isRound?: boolean; plays?: boolean };

const Line = ({ title, cover, facts, isRound, plays }: LineProps) => (
  <>
    <Cover address={cover} isRound={isRound} />
    <span class="main cut">
      {title}
      <span class="by">{facts}</span>
    </span>
    {plays && <Icon name="play" />}
  </>
);
