import type { Signal } from "@preact/signals";
import { useLayoutEffect, useRef } from "preact/hooks";
import { type Dialog, useApp } from "../state/app.ts";
import { SHORTCUTS } from "../state/keys.ts";
import { texts } from "../texts/texts.ts";

export function DialogView() {
  const { dialog } = useApp();
  return dialog.value && <OpenDialog kind={dialog.value} />;
}

function OpenDialog({ kind }: { kind: Dialog }) {
  const { dialog } = useApp();
  const box = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (!box.current) return;
    box.current.showModal();
    // The browser gives the focus to the first button, and scrolls down to it when it stands below a long text.
    box.current.scrollTop = 0;
  }, []);
  const close = () => {
    dialog.value = null;
  };
  return (
    <dialog ref={box} onClose={close}>
      {typeof kind === "object" ? (
        <DeleteContent id={kind.deleting} close={() => box.current?.close()} />
      ) : (
        <>
          {kind === "settings" ? <SettingsContent /> : <KeysContent />}
          <div class="dialog-buttons">
            <button type="button" class="pill main" onClick={() => box.current?.close()}>
              {texts.done}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

/** Asks before a playlist is deleted. "Keep it" comes first, so it has the focus and Enter deletes nothing. */
function DeleteContent({ id, close }: { id: string; close: () => void }) {
  const { playlists, editing } = useApp();
  const { playlist, isComplete } = playlists.playlist(id).value;
  if (!playlist) return null;
  return (
    <>
      <h2>{texts.deleteQuestion(playlist.title)}</h2>
      <p>{texts.deleteConsequences(isComplete ? playlist.entries.length : null)}</p>
      <div class="dialog-buttons">
        <button type="button" class="pill" onClick={close}>
          {texts.keepPlaylist}
        </button>
        <button
          type="button"
          class="pill danger"
          onClick={() => {
            close();
            editing.delete(id);
          }}
        >
          {texts.deletePlaylist}
        </button>
      </div>
    </>
  );
}

function SettingsContent() {
  const { settings } = useApp();
  return (
    <>
      <h2>{texts.settings}</h2>
      <Setting
        label={texts.covers}
        setting={settings.hasCovers}
        choices={[
          [true, texts.show],
          [false, texts.hide],
        ]}
      />
      <Setting
        label={texts.shuffle}
        setting={settings.shuffleKind}
        choices={[
          ["spread", texts.shuffleSpread],
          ["random", texts.shuffleRandom],
        ]}
      />
      <Setting
        label={texts.atQueueEnd}
        setting={settings.isAutoplayOn}
        choices={[
          [false, texts.stopAtEnd],
          [true, texts.autoplayAtEnd],
        ]}
      />
      <Setting
        label={texts.startPage}
        setting={settings.startPage}
        choices={[
          ["reframe", texts.startWithOurs],
          ["normal", texts.startWithNormal],
        ]}
      />
    </>
  );
}

type SettingProps<Value> = { label: string; setting: Signal<Value>; choices: [value: Value, name: string][] };

function Setting<Value>({ label, setting, choices }: SettingProps<Value>) {
  return (
    <div class="setting">
      <span>{label}</span>
      <span class="choices">
        {choices.map(([value, name]) => (
          <button
            key={name}
            type="button"
            class={`pill ${setting.value === value ? "on" : ""}`}
            aria-pressed={setting.value === value}
            onClick={() => {
              setting.value = value;
            }}
          >
            {name}
          </button>
        ))}
      </span>
    </div>
  );
}

const KeysContent = () => (
  <>
    <h2>{texts.keyboardShortcuts}</h2>
    <div class="keys">
      {SHORTCUTS.map(([keys, meaning]) => (
        <>
          <kbd>{keys}</kbd>
          <span>{meaning}</span>
        </>
      ))}
    </div>
  </>
);
