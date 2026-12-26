import { missingSongs } from "../../rules/missing-songs.ts";
import { useApp } from "../../state/app.ts";
import { texts } from "../../texts/texts.ts";
import type { Song } from "../../youtube/types.ts";
import { Icon } from "../icon.tsx";

/** Adds the songs of releases that the open playlist has in no version. Without a playlist to add to it shows nothing. */
export function AddMissing({ releases }: { releases: { songs: Song[] }[] }) {
  const { editableView, editing, presence } = useApp();
  const view = editableView.value;
  const title = view?.content.value.playlist?.title;
  if (!view || title === undefined) return null;
  // Songs that are not read yet would count as missing.
  const missing = missingSongs(releases, presence.value);
  const hasSome = releases.some(({ songs }) => songs.some((song) => presence.value(song) !== null));
  if (!missing.length) {
    return hasSome ? (
      <span class="all-here" title={texts.allHereHint(title)}>
        <Icon name="check" />
        {texts.allHere}
      </span>
    ) : null;
  }
  if (!view.content.value.isComplete) return null;
  return (
    <button
      type="button"
      class="pill add-missing"
      title={texts.addMissingHint(missing.length, title)}
      onClick={() => editing.add(missing, view.place.id)}
    >
      {texts.addMissing(missing.length, hasSome)}
    </button>
  );
}
