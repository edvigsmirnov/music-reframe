import type { LeftOutCounts } from "../rules/edit-steps.ts";
import type { Sort, SortColumn } from "../rules/sorting.ts";
import type { Privacy } from "../youtube/types.ts";
import { type Choice, chooseLanguage } from "./choose.ts";
import { formatsOf } from "./formats.ts";
import type { Plural, Text } from "./language.ts";

/** The texts of a language, those with values as functions. */
export function textsIn({ language, tag }: Choice) {
  const { parts, ...list } = language;
  const formats = formatsOf(tag);
  const plurals = new Intl.PluralRules(tag);

  function fill<Names extends string>(text: Text<Names>, values: Record<NoInfer<Names>, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (_, name: Names) => {
      const value = values[name];
      return typeof value === "number" ? formats.number(value) : value;
    });
  }

  const formFor = <Names extends string>(count: number, forms: Plural<Names>): Text<Names> =>
    forms[plurals.select(count)] ?? forms.other ?? "";

  const joined = (items: string[]) => items.join(parts.comma);

  function duration(seconds: number): string {
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return fill(parts.minutes, { minutes });
    return fill(parts.hours, { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
  }

  function leftOut({ refused, staying, keptPlaylists }: LeftOutCounts): string[] {
    const facts: string[] = [];
    if (refused) facts.push(fill(formFor(refused, parts.refusedSongs), { count: refused }));
    if (staying) facts.push(fill(formFor(staying, parts.stayingSongs), { count: staying }));
    if (keptPlaylists) facts.push(parts.keptPlaylist);
    return facts;
  }

  return {
    ...list,
    textSize: (percent: number) => fill(list.textSize, { percent }),
    searchSource: (typed: string) => fill(list.searchSource, { typed }),
    inPlaylists: (titles: string[]) => fill(list.inPlaylists, { titles: joined(titles) }),
    allOf: (count: number) => fill(list.allOf, { count }),
    firstOf: (shown: number, count: number) => fill(list.firstOf, { shown, count }),
    nothingFound: (typed: string) => fill(list.nothingFound, { typed }),

    queueFacts(count: number, seconds: number, from: string | null) {
      const next = ` · ${fill(parts.queueNext, { count, duration: duration(seconds) })}`;
      return from ? `${next} · ${fill(parts.queueSource, { title: from })}` : next;
    },
    queueFrom: (title: string) => fill(list.queueFrom, { title }),
    clearedQueue: (count: number) => fill(formFor(count, list.clearedQueue), { count }),
    moveSongsTo: (count: number) => fill(formFor(count, list.moveSongsTo), { count }),
    addSongsTo: (count: number) => fill(formFor(count, list.addSongsTo), { count }),
    addMissing: (count: number, hasSome: boolean) => fill(hasSome ? parts.addMissing : parts.addAll, { count }),
    addMissingHint: (count: number, playlist: string) => fill(formFor(count, list.addMissingHint), { count, playlist }),
    allHereHint: (playlist: string) => fill(list.allHereHint, { playlist }),
    checkingReleases: (done: number, total: number) => fill(list.checkingReleases, { done, total }),
    releasesUnread: (count: number) => fill(formFor(count, list.releasesUnread), { count }),
    addToNamed: (playlist: string) => fill(list.addToNamed, { playlist }),
    addNamedTo: (song: string, playlist: string) => fill(list.addNamedTo, { song, playlist }),
    newPlaylistNamed: (title: string) => fill(list.newPlaylistNamed, { title }),
    playlistsUnread: (count: number) => fill(formFor(count, list.playlistsUnread), { count }),
    savedQueue: (from: string | null) => (from ? fill(parts.savedQueueFrom, { title: from }) : parts.savedQueue),
    playingNext: (count: number) => fill(formFor(count, list.playingNext), { count }),
    addedToQueue: (count: number) => fill(formFor(count, list.addedToQueue), { count }),
    radioOf: (title: string) => fill(list.radioOf, { title }),
    radioFollows: (title: string) => fill(list.radioFollows, { title }),
    noRadio: (title: string) => fill(list.noRadio, { title }),
    queueMore: (count: number) => fill(formFor(count, list.queueMore), { count }),

    openNamed: (kind: "artist" | "album", name: string) => fill(list.openNamed[kind], { name }),
    songsHere: (count: number, total: number) => fill(list.songsHere, { count, total }),
    videosOf: (name: string) => fill(list.videosOf, { name }),
    foldNamed: (title: string) => fill(list.foldNamed, { title }),
    unfoldNamed: (title: string) => fill(list.unfoldNamed, { title }),
    playNamed: (title: string) => fill(list.playNamed, { title }),
    afterAd: (title: string) => fill(list.afterAd, { title }),
    accountOf: (name: string) => fill(list.accountOf, { name }),

    savingEdits: (count: number) => fill(formFor(count, list.savingEdits), { count }),
    stoppedEdits: (count: number) => fill(formFor(count, list.stoppedEdits), { count }),
    editedAt: formats.dateAndTime,
    editStopped: (label: string, problem: string) => fill(list.editStopped, { label, problem }),
    editWithLeftOut: (label: string, counts: LeftOutCounts) =>
      fill(list.editWithLeftOut, { label, facts: joined(leftOut(counts)) }),
    leftOut,
    savedByOtherTab: (label: string) => fill(list.savedByOtherTab, { label }),
    undone: (label: string) => fill(list.undone, { label }),
    addedSongs(count: number, title: string, present: number, unavailable: number) {
      const facts = [fill(formFor(count, parts.addedSongs), { count, title })];
      if (present) facts.push(fill(formFor(present, parts.presentSongs), { count: present }));
      if (unavailable) facts.push(fill(formFor(unavailable, parts.unavailableSongs), { count: unavailable }));
      return joined(facts);
    },
    movedSongs: (count: number, from: string, to: string) => fill(formFor(count, list.movedSongs), { count, from, to }),
    removedSongs: (count: number, title: string) => fill(formFor(count, list.removedSongs), { count, title }),
    /** Names the playlist, or tells how many there are when `title` is null. */
    removedDuplicates(count: number, title: string | null, playlistCount: number) {
      if (title !== null) return fill(formFor(count, parts.removedDuplicates), { count, title });
      const playlists = fill(formFor(playlistCount, parts.severalPlaylists), { count: playlistCount });
      return fill(formFor(count, parts.removedDuplicatesAcross), { count, playlists });
    },
    reorderedSongs: (count: number, title: string) => fill(formFor(count, list.reorderedSongs), { count, title }),
    savedSorting(title: string, { column, isDescending }: Sort) {
      const label = fill(parts.savedSorting[column], { title });
      return isDescending ? fill(parts.descending, { label }) : label;
    },
    reversedPlaylist: (title: string) => fill(list.reversedPlaylist, { title }),
    shuffledPlaylist: (title: string) => fill(list.shuffledPlaylist, { title }),
    alreadyInOrder: (title: string) => fill(list.alreadyInOrder, { title }),

    duplicatesIn: (title: string) => fill(list.duplicatesIn, { title }),
    duplicateCount: (count: number) => fill(formFor(count, list.duplicateCount), { count }),
    songsRepeated: (count: number) => fill(formFor(count, list.songsRepeated), { count }),
    songsAcross: (count: number) => fill(formFor(count, list.songsAcross), { count }),
    readingPlaylists: (done: number, total: number) => fill(list.readingPlaylists, { done, total }),
    comparingVersions: (done: number, total: number) => fill(list.comparingVersions, { done, total }),
    checkingCopies: (done: number, total: number) => fill(list.checkingCopies, { done, total }),
    placeInList: (number: number) => fill(list.placeInList, { number }),
    placeInPlaylist: (title: string, number: number) => fill(list.placeInPlaylist, { title, number }),
    removeTicked: (count: number) => fill(list.removeTicked, { count }),
    removeNamedFrom: (song: string, playlist: string) => fill(list.removeNamedFrom, { song, playlist }),
    createdPlaylist: (title: string, count: number) =>
      count
        ? fill(formFor(count, parts.createdPlaylist), { title, count })
        : fill(parts.createdEmptyPlaylist, { title }),
    renamedPlaylist: (before: string, title: string) => fill(list.renamedPlaylist, { before, title }),
    changedPrivacy: (title: string, privacy: Privacy) => fill(list.changedPrivacy[privacy], { title }),
    deletedPlaylist: (title: string) => fill(list.deletedPlaylist, { title }),
    likedSongs: (count: number) => fill(formFor(count, list.likedSongs), { count }),
    unlikedSongs: (count: number) => fill(formFor(count, list.unlikedSongs), { count }),
    dislikedSongs: (count: number) => fill(formFor(count, list.dislikedSongs), { count }),
    deleteQuestion: (title: string) => fill(list.deleteQuestion, { title }),
    /** `count` is null while the playlist is still read. */
    deleteConsequences(count: number | null) {
      const deletion =
        count === null ? parts.deletesPlaylist : fill(formFor(count, parts.deletesPlaylistWith), { count });
      return fill(parts.deleteConsequences, { deletion });
    },

    allPlaylistsFile: (day: string) => fill(list.allPlaylistsFile, { day }),
    savedToFile: (title: string) => fill(list.savedToFile, { title }),
    savedAllToFile(count: number, unread: number) {
      const saved = fill(formFor(count, parts.savedPlaylists), { count });
      return unread ? fill(formFor(unread, parts.savedExceptUnread), { saved, count: unread }) : saved;
    },
    alreadyIn: (title: string) => fill(list.alreadyIn, { title }),

    places: (kind: "album" | "artist", count: number) => fill(formFor(count, list.places[kind]), { count }),
    songs: (count: number) => fill(formFor(count, list.songs), { count }),
    readSoFar: (counted: string) => fill(list.readSoFar, { counted }),
    duration,
    addedToLiked: (title: string) => fill(list.addedToLiked, { title }),
    disliked: (title: string) => fill(list.disliked, { title }),
    likeRemoved: (title: string) => fill(list.likeRemoved, { title }),
    likeFailed: (title: string) => fill(list.likeFailed, { title }),
    followNamed: (name: string) => fill(list.followNamed, { name }),
    unfollowNamed: (name: string) => fill(list.unfollowNamed, { name }),
    nowFollowing: (name: string) => fill(list.nowFollowing, { name }),
    noLongerFollowing: (name: string) => fill(list.noLongerFollowing, { name }),
    followFailed: (name: string) => fill(list.followFailed, { name }),
    blockHidden: (title: string) => fill(list.blockHidden, { title }),
    hideNamed: (title: string) => fill(list.hideNamed, { title }),
    moveUp: (title: string) => fill(list.moveUp, { title }),
    moveDown: (title: string) => fill(list.moveDown, { title }),
    newReleaseCount: (count: number) => fill(formFor(count, list.newReleaseCount), { count }),
    /** `day` is a date such as "2026-05-31". */
    day: (day: string) => formats.date(new Date(`${day}T12:00:00`)),
    readingArtists: (done: number, total: number) => fill(list.readingArtists, { done, total }),
    artistsReadAt: (time: Date) => fill(list.artistsReadAt, { time: formats.dateAndTime(time) }),
    sharedPlaylist: (people: string) => fill(list.sharedPlaylist, { people }),
    yearProgress: (known: number, total: number) => fill(list.yearProgress, { known, total }),
    sortBy: (column: SortColumn) => list.sortBy[column],
    menuOf: (kind: keyof typeof list.menuOf) => list.menuOf[kind],
    selected: (count: number) => fill(formFor(count, list.selected), { count }),
    noMatch: (typed: string) => fill(list.noMatch, { typed }),
  };
}

/** YouTube Music has set the language of its page before the extension starts; the tests have no page and get English. */
export const pageLanguage = typeof document === "undefined" ? "en" : document.documentElement.lang;

const choice = chooseLanguage(pageLanguage);

/** The language of `texts`: that of the page, or English when there is no list for it. */
export const textsTag = choice.tag;

export const texts = textsIn(choice);
