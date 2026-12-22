import type { ListView } from "../../state/list-view.ts";
import { texts } from "../../texts/en.ts";
import { IconButton } from "../common.tsx";

/** Shows from the second selected song on. */
export function SelectionBar({ view }: { view: ListView }) {
  const count = view.selected.value.size;
  if (count < 2) return null;
  return (
    <div class="selection-bar">
      <span>{texts.selected(count)}</span>
      <IconButton icon="close" label={texts.clearSelection} onClick={() => view.clearSelection()} />
    </div>
  );
}
