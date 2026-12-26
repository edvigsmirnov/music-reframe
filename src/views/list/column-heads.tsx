import type { SortColumn } from "../../rules/sorting.ts";
import type { ListView } from "../../state/list-view.ts";
import { texts } from "../../texts/texts.ts";

export function ColumnHeads({ view, isLarge }: { view: ListView; isLarge: boolean }) {
  const sort = view.sort.value;
  const head = (column: SortColumn) => (
    <button type="button" class={`cut ${column}`} title={texts.sortBy(column)} onClick={() => view.sortBy(column)}>
      {texts.columns[column]}
      {sort?.column === column && (sort.isDescending ? " ↓" : " ↑")}
    </button>
  );
  return (
    <div class="columns row">
      <button
        type="button"
        class="number"
        title={texts.ownOrder}
        onClick={() => {
          view.sort.value = null;
        }}
      >
        #
      </button>
      {isLarge ? (
        <span class="title">
          {head("title")}
          {head("artist")}
        </span>
      ) : (
        <>
          {head("title")}
          {head("artist")}
        </>
      )}
      {head("album")}
      {head("year")}
      <span />
      {head("time")}
    </div>
  );
}
