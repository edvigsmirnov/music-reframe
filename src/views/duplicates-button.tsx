import { useMemo } from "preact/hooks";
import type { Playlist } from "../library/playlists.ts";
import { duplicateGroups } from "../rules/duplicates.ts";
import { useApp } from "../state/app.ts";
import { texts } from "../texts/texts.ts";

/** Says how many songs an own playlist holds more than once, and leads to them; nothing when there are none. */
export function DuplicatesButton({ playlist: { id, entries, isOwn } }: { playlist: Playlist }) {
  const { openList } = useApp();
  const count = useMemo(() => (isOwn ? duplicateGroups([{ id, entries }], false).length : 0), [id, entries, isOwn]);
  if (!count) return null;
  return (
    <button
      type="button"
      class="pill duplicates"
      title={texts.duplicateCountHint}
      onClick={() => openList({ kind: "duplicates", id })}
    >
      {texts.duplicateCount(count)}
    </button>
  );
}
