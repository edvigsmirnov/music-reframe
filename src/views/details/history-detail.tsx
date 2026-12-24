import { useApp } from "../../state/app.ts";
import { ALL_EDITS, canDismiss, type HistoryRow, waitsForUser } from "../../state/edit-actions.ts";
import type { OpenDetail } from "../../state/right-side.ts";
import { texts } from "../../texts/en.ts";
import { Empty } from "../common.tsx";

/** The changes of all playlists, or of one, the last one first. */
export function HistoryDetail({ open }: { open: OpenDetail }) {
  const { editing, edits } = useApp();
  const { id } = open.detail;
  const rows = editing.history.value.filter(({ edit }) => id === ALL_EDITS || edits.changes(edit, id));
  if (!rows.length) return <Empty>{texts.noEdits}</Empty>;
  return rows.map((row) => <EditRow key={row.edit.id} row={row} />);
}

function EditRow({ row }: { row: HistoryRow }) {
  const { editing, edits } = useApp();
  const { edit, state, problem, canUndo, canFinish } = row;
  const facts = [
    state !== "saving" && texts.editedAt(new Date(edit.madeAt)),
    texts.editStates[state],
    problem && texts.editProblems[problem],
    ...texts.leftOutSongs(edits.leftOutCounts(edit)),
  ];
  return (
    <div
      class={`small-row edit-row ${state} ${waitsForUser(row) ? "needs-decision" : ""}`}
      tabIndex={-1}
      data-row="edit"
    >
      <span class="main">
        {edit.label}
        <div class="side">{facts.filter(Boolean).join(" · ")}</div>
      </span>
      <span class="edit-buttons">
        {canFinish && (
          <button type="button" class="pill" title={texts.finishHint} onClick={() => editing.finish(edit)}>
            {texts.finish}
          </button>
        )}
        {canUndo && (
          <button type="button" class="pill" onClick={() => editing.undo(edit)}>
            {texts.undo}
          </button>
        )}
        {canDismiss(row) && (
          <button type="button" class="pill" title={texts.dismissHint} onClick={() => editing.dismiss(edit)}>
            {texts.dismiss}
          </button>
        )}
      </span>
    </div>
  );
}
