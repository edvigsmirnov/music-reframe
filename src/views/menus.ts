import type { MusicPlace } from "../rules/places.ts";
import { useApp } from "../state/app.ts";
import type { OwnRows } from "../state/edit-actions.ts";
import type { MenuEntry } from "../state/menu.ts";
import { toggled } from "../state/settings.ts";
import { texts } from "../texts/texts.ts";
import type { Named, Privacy, Song } from "../youtube/types.ts";

const PRIVACIES: Privacy[] = ["PRIVATE", "UNLISTED", "PUBLIC"];

type SongMenuOptions = { more?: MenuEntry[]; own?: OwnRows | null };

/** The menus of songs and places, the same wherever they stand. They leave out what is on screen already. */
export function useMenus() {
  const { settings, menu, lists, right, openList, openDetail, playPlace, shufflePlace, queueActions } = useApp();
  const { playlists, albums, artists, isSignedIn, reactions, openSong, editing, editableView, presence } = useApp();
  const { songsOf, removeRows, areAllLiked, files, dialog } = useApp();

  const isInList = (place: MusicPlace) => lists.isOpen(place);

  const linksTo = (kind: "artist" | "album", names: Named[]): MenuEntry[] =>
    names.flatMap(({ id, name }) =>
      id && !right.isOpen({ kind, id })
        ? [{ label: texts.openNamed(kind, name), run: () => openDetail({ kind, id }) }]
        : [],
    );

  const reactionsTo = (song: Song): MenuEntry[] => {
    if (!isSignedIn) return [];
    const like = reactions.likeOf(song);
    return [
      "line",
      { label: like === "like" ? texts.unlike : texts.like, run: () => reactions.toggleLike(song, "like") },
      {
        label: like === "dislike" ? texts.removeDislike : texts.dislike,
        run: () => reactions.toggleLike(song, "dislike"),
      },
    ];
  };

  /** A place in the open playlist shows only while its own order does. */
  const addingAfterSelected = (song: Song): MenuEntry[] => {
    const view = editableView.value;
    const selectedId = view?.sort.value ? null : view?.selectedEntries.value.at(-1)?.entryId;
    if (!view || !selectedId || presence.value(song) === "here") return [];
    const run = () => editing.addAfter([song], view.place.id, selectedId);
    return [{ label: texts.addAfterSelected, run }];
  };

  const addingTo = (song: Song): MenuEntry[] => {
    if (!isSignedIn || !song.isAvailable) return [];
    return [{ label: texts.addToPlaylist, run: () => menu.pickPlaylist([song]) }, ...addingAfterSelected(song)];
  };

  const movingFrom = (own: OwnRows): MenuEntry => {
    const songs = own.entries.map(({ song }) => song);
    return { label: texts.moveToPlaylist, run: () => menu.pickPlaylist(songs, { from: own }) };
  };

  const editsOf = (own: OwnRows): MenuEntry[] => [
    "line",
    { label: texts.moveToTop, run: () => editing.moveToEdge(own, "top") },
    { label: texts.moveToEnd, run: () => editing.moveToEdge(own, "end") },
    { label: texts.removeFromPlaylist, run: () => removeRows(own) },
  ];

  /** What concerns the order and the repeats of a whole playlist. */
  const arranging = (playlistId: string): MenuEntry[] => {
    const { playlist, isComplete } = playlists.playlist(playlistId).value;
    if (!playlist || !isComplete || playlist.entries.length < 2) return [];
    return [
      { label: texts.findDuplicates, run: () => openList({ kind: "duplicates", id: playlistId }) },
      { label: texts.reverseOrder, run: () => editing.reverse(playlistId) },
      { label: texts.shuffleOrder, run: () => editing.shuffle(playlistId) },
    ];
  };

  const askNewName = (playlistId: string, title: string) =>
    menu.askName({
      heading: texts.playlistName,
      value: title,
      confirmLabel: texts.rename,
      confirm: (name) => editing.rename(playlistId, name),
    });

  const choosePrivacy = (playlistId: string) => {
    const current = playlists.playlist(playlistId).value.playlist?.privacy;
    menu.openNext([
      { heading: texts.whoCanOpen },
      ...PRIVACIES.map((privacy) => ({
        label: texts.privacies[privacy],
        isChosen: privacy === current,
        run: () => editing.setPrivacy(playlistId, privacy),
      })),
    ]);
  };

  const askToDelete = (playlistId: string) => {
    dialog.value = { deleting: playlistId };
  };

  return {
    /**
     * `more` holds what only this place offers, such as leaving the queue. `own` is the row the song stands in when the
     * user can change its playlist.
     */
    openSongMenu(event: MouseEvent, song: Song, play: () => void, { more = [], own = null }: SongMenuOptions = {}) {
      menu.open(event, [
        { label: texts.play, run: play },
        { label: texts.playNext, run: () => queueActions.add([song], "next") },
        { label: texts.addToQueue, run: () => queueActions.add([song], "end") },
        ...addingTo(song),
        ...(own && song.isAvailable ? [movingFrom(own)] : []),
        { label: texts.startRadio, run: () => queueActions.startRadioOfSong(song) },
        ...more,
        ...reactionsTo(song),
        "line",
        ...linksTo("artist", song.artists),
        ...linksTo("album", song.album ? [song.album] : []),
        ...(right.isOpen({ kind: "song", id: song.videoId })
          ? []
          : [{ label: texts.openSong, run: () => openSong(song) }]),
        ...(own ? editsOf(own) : []),
      ]);
    },

    /** The menu of several selected songs. */
    openSongsMenu(event: MouseEvent, songs: Song[], own: OwnRows | null) {
      const like = areAllLiked(songs) ? "none" : "like";
      menu.open(event, [
        { heading: texts.songs(songs.length) },
        { label: texts.playNext, run: () => queueActions.add(songs, "next") },
        { label: texts.addToQueue, run: () => queueActions.add(songs, "end") },
        ...(isSignedIn
          ? [
              { label: texts.addToPlaylist, run: () => menu.pickPlaylist(songs) },
              ...(own ? [movingFrom(own)] : []),
              { label: like === "like" ? texts.like : texts.unlike, run: () => editing.likeAll(songs, like) },
            ]
          : []),
        ...(own ? editsOf(own) : []),
      ]);
    },

    openLibraryMenu(event: MouseEvent, readAgain: () => void) {
      menu.open(event, [{ heading: texts.library }, { label: texts.readAgain, run: readAgain }]);
    },

    /** `readAgain` is for a list of songs, since all songs of an artist are read apart from the artist's page. */
    openPlaceMenu(event: MouseEvent, place: MusicPlace, title: string, readAgain?: () => void) {
      const { kind, id } = place;
      const isPlaylist = kind === "playlist";
      const isOwn = isPlaylist && editing.isEditable(id);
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
        "line",
        { label: texts.play, run: () => playPlace(place) },
        { label: texts.shuffle, run: () => shufflePlace(place) },
        { label: texts.playNext, run: () => queueActions.addPlace(place, "next") },
        { label: texts.addToQueue, run: () => queueActions.addPlace(place, "end") },
        ...(isSignedIn ? [{ label: texts.addToPlaylist, run: () => menu.pickPlaylist(songsOf(place)) }] : []),
        { label: texts.startRadio, run: () => queueActions.startRadio(place, title) },
        "line",
        ...(kind === "artist" && isSignedIn
          ? [
              {
                label: reactions.isFollowed(id) ? texts.unfollow : texts.follow,
                run: () => reactions.toggleFollowed(id, title),
              },
            ]
          : []),
        ...linksTo("artist", album?.artists ?? []),
        ...(isListed ? [pin] : []),
        ...(isOwn
          ? [
              ...arranging(id),
              { label: texts.changesOfPlaylist, run: () => openDetail({ kind: "history", id }) },
              "line" as const,
              { label: texts.renamePlaylist, run: () => askNewName(id, title) },
              { label: texts.changePrivacy, run: () => choosePrivacy(id) },
            ]
          : []),
        { label: texts.readAgain, run: readAgain ?? readPlace },
        ...(isPlaylist ? [{ label: texts.saveToFile, run: () => files.save(id) }] : []),
        ...(isOwn ? [{ label: texts.askToDelete, run: () => askToDelete(id) }] : []),
      ]);
    },
  };
}
