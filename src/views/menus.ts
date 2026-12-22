import type { MusicPlace } from "../rules/places.ts";
import { useApp } from "../state/app.ts";
import type { MenuEntry } from "../state/menu.ts";
import { toggled } from "../state/settings.ts";
import { texts } from "../texts/en.ts";
import type { Named, Song } from "../youtube/types.ts";

/** The menus of songs and places, the same wherever they stand. They leave out what is on screen already. */
export function useMenus() {
  const { settings, menu, lists, right, openList, openDetail, playPlace, playlists, albums, artists } = useApp();

  const isInList = (place: MusicPlace) => lists.isOpen(place);

  const linksTo = (kind: "artist" | "album", names: Named[]): MenuEntry[] =>
    names.flatMap(({ id, name }) =>
      id && !right.isOpen({ kind, id })
        ? [{ label: texts.openNamed(kind, name), run: () => openDetail({ kind, id }) }]
        : [],
    );

  return {
    openSongMenu(event: MouseEvent, song: Song, play: () => void) {
      menu.open(event, [
        { label: texts.play, run: play },
        ...linksTo("artist", song.artists),
        ...linksTo("album", song.album ? [song.album] : []),
      ]);
    },

    openLibraryMenu(event: MouseEvent, readAgain: () => void) {
      menu.open(event, [{ heading: texts.library }, { label: texts.readAgain, run: readAgain }]);
    },

    /** `readAgain` is for a list of songs, since all songs of an artist are read apart from the artist's page. */
    openPlaceMenu(event: MouseEvent, place: MusicPlace, title: string, readAgain?: () => void) {
      const { kind, id } = place;
      const isPlaylist = kind === "playlist";
      const onRight = {
        label: isPlaylist || isInList(place) ? texts.openBeside : texts.open,
        run: () => openDetail(place),
      };
      const inList = { label: isPlaylist ? texts.open : texts.openAsList, run: () => openList(place) };
      const opening = [!isInList(place) && inList, !right.isOpen(place) && onRight].filter((entry) => entry !== false);
      const album = kind === "album" ? albums.album(id).value.album : null;
      const isPinned = settings.pinnedPlaylists.value.includes(id);
      const isListed = isPlaylist && playlists.list.value?.some((each) => each.id === id);
      const pin = {
        label: isPinned ? texts.unpin : texts.pin,
        run: () => {
          settings.pinnedPlaylists.value = toggled(settings.pinnedPlaylists.value, id);
        },
      };
      const readPlace = () => ({ playlist: playlists, album: albums, artist: artists })[kind].read(id);
      menu.open(event, [
        { heading: title },
        ...(isPlaylist ? opening : opening.toReversed()),
        { label: texts.play, run: () => playPlace(place) },
        ...linksTo("artist", album?.artists ?? []),
        ...(isListed ? [pin] : []),
        { label: texts.readAgain, run: readAgain ?? readPlace },
      ]);
    },
  };
}
