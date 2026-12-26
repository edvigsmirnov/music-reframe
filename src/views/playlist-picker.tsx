import { useSignal } from "@preact/signals";
import { matches } from "../rules/matching.ts";
import { useApp } from "../state/app.ts";
import type { Picking } from "../state/menu.ts";
import { texts } from "../texts/texts.ts";
import { Cut } from "./common.tsx";
import { Icon } from "./icon.tsx";

/** The own playlists to add songs to, or to move them to, in the menu. Enter takes the first one. */
export function PlaylistPicker({ picking }: { picking: Picking }) {
  const { menu, orderedPlaylists, playlists, editing } = useApp();
  const typed = useSignal("");
  const songs = picking.songs.value;
  if (songs?.length === 0) return <div class="menu-label">{texts.noSongsToAdd}</div>;

  const newTitle = typed.value.trim();
  const listed = orderedPlaylists.value ?? [];
  const { from } = picking;
  const found = listed.filter(
    ({ id, title }) => editing.isEditable(id) && id !== from?.playlistId && matches(newTitle, title),
  );
  const unreadCount = listed.filter(({ id }) => !playlists.playlist(id).value.playlist).length;

  const add = async (playlistId: string) => {
    menu.close();
    if (from) await editing.move(from, playlistId);
    else await editing.add(picking.whenRead, playlistId);
  };
  const create = () => {
    menu.close();
    editing.create(newTitle, picking.whenRead, from);
  };
  const nameSongs = from ? texts.moveSongsTo : texts.addSongsTo;
  const takeFirst = () => {
    const [first] = found;
    if (first) add(first.id);
    else if (newTitle) create();
  };
  return (
    <form
      class="picker"
      onSubmit={(event) => {
        event.preventDefault();
        takeFirst();
      }}
    >
      <div class="menu-label">{songs ? nameSongs(songs.length) : texts.addTo}</div>
      <input
        type="search"
        placeholder={texts.findPlaylist}
        aria-label={texts.findPlaylist}
        value={typed.value}
        onInput={(event) => {
          typed.value = event.currentTarget.value;
        }}
      />
      <div class="picker-list">
        {found.map(({ id, title }) => (
          <button key={id} type="button" role="menuitem" onClick={() => add(id)}>
            <Cut text={title} />
            {songs && editing.hasAll(id, songs) && (
              <span class="already">
                <Icon name="check" />
                {texts.alreadyThere}
              </span>
            )}
          </button>
        ))}
        {newTitle && (
          <button type="button" role="menuitem" onClick={create}>
            <Cut text={texts.newPlaylistNamed(newTitle)} />
          </button>
        )}
        {unreadCount > 0 && <div class="menu-label">{texts.playlistsUnread(unreadCount)}</div>}
      </div>
    </form>
  );
}
