import { useSignalEffect } from "@preact/signals";
import { useLayoutEffect, useRef } from "preact/hooks";
import { clock } from "../../rules/clock.ts";
import type { Copy } from "../../rules/duplicates.ts";
import { ACROSS_ALL, INSIDE_EACH } from "../../rules/places.ts";
import { useApp } from "../../state/app.ts";
import { type DuplicateGroup, type DuplicatesView, rowKeyOf } from "../../state/duplicates-view.ts";
import { texts } from "../../texts/en.ts";
import { Choices, Cover, Empty, IconButton } from "../common.tsx";
import { isOnControl, namesOf } from "../links.tsx";
import { useMenus } from "../menus.ts";
import { focusRow, PlayButton } from "../small-rows.tsx";
import { Head, RowSizeButton } from "./list-head.tsx";
import { LoadingRows, Unreadable } from "./list-states.tsx";

/** Songs that stand more than once, with ticks at the rows to remove. */
export function DuplicatesPane({ view }: { view: DuplicatesView }) {
  const { settings } = useApp();
  const isLarge = settings.largeRowLists.value.includes("duplicates");
  // Not only at the opening, since playlists arrive while the page is open.
  useSignalEffect(() => {
    view.needAlbums();
    view.checkCopies();
  });
  return (
    <main class={`list ${isLarge ? "large" : ""}`}>
      <DuplicatesHead view={view} />
      {!view.playlistId && <ScopeChoices view={view} />}
      <DuplicatesBody view={view} />
    </main>
  );
}

function DuplicatesHead({ view }: { view: DuplicatesView }) {
  const { playlists, editing, lists, menu } = useApp();
  const { playlistId } = view;
  const title = playlistId ? playlists.playlist(playlistId).value.playlist?.title : null;
  const count = view.tickedCount.value;
  return (
    <Head
      title={title ? texts.duplicatesIn(title) : texts.duplicates}
      facts={<div class="meta cut">{factsOf(view) || "\u00a0"}</div>}
    >
      {count > 0 && (
        <button
          type="button"
          class="pill main"
          title={texts.removeTickedHint}
          onClick={() => editing.removeCopies(view.tickedRows.value)}
        >
          {texts.removeTicked(count)}
        </button>
      )}
      {playlistId && (
        <button type="button" class="pill" onClick={() => lists.returnTo({ kind: "playlist", id: playlistId })}>
          {texts.backToPlaylist}
        </button>
      )}
      <RowSizeButton group="duplicates" />
      <IconButton
        icon="more"
        label={texts.pageMenu}
        onClick={(event) =>
          menu.open(event, [{ heading: texts.duplicates }, { label: texts.readAgain, run: () => view.readAgain() }])
        }
      />
    </Head>
  );
}

function factsOf(view: DuplicatesView): string {
  const groups = view.groups.value;
  const { done, failed, total } = view.reading.value;
  const compared = groups.filter(({ isCompared }) => isCompared.value).length;
  const checking = view.checking.value;
  const isAcross = view.place.id === ACROSS_ALL;
  const facts = [
    groups.length > 0 && (isAcross ? texts.songsAcross(groups.length) : texts.songsRepeated(groups.length)),
    !view.playlistId && done + failed < total && texts.readingPlaylists(done, total),
    !view.playlistId && failed > 0 && texts.playlistsUnread(failed),
    compared < groups.length && texts.comparingVersions(compared, groups.length),
    checking.done < checking.total &&
      (view.isChecking.value ? texts.checkingCopies(checking.done, checking.total) : texts.copiesUnread),
  ];
  return facts.filter(Boolean).join(" · ");
}

const SCOPES = [
  { choice: INSIDE_EACH, label: texts.insideEach },
  { choice: ACROSS_ALL, label: texts.acrossAll },
];

const ScopeChoices = ({ view }: { view: DuplicatesView }) => {
  const { lists } = useApp();
  return (
    <div class="list-sections choices">
      <Choices
        choices={SCOPES}
        chosen={view.place.id}
        onChoose={(id) => id !== view.place.id && lists.replace({ kind: "duplicates", id })}
      />
    </div>
  );
};

function DuplicatesBody({ view }: { view: DuplicatesView }) {
  const { isSignedIn, playlists } = useApp();
  const { done, failed, total } = view.reading.value;
  const problem = view.problem.value ?? playlists.listProblem.value;
  if (!isSignedIn) return <Empty>{texts.duplicatesSignedOut}</Empty>;
  if (view.groups.value.length) return <Groups key={view} view={view} />;
  if (problem && (done === 0 || (failed > 0 && done + failed === total)))
    return <Unreadable problem={problem} retry={() => view.readAgain()} />;
  if (total === 0 || done + failed < total) return <LoadingRows />;
  return <Empty>{texts.noDuplicates}</Empty>;
}

function Groups({ view }: { view: DuplicatesView }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = view.scrollTop;
  }, []);
  return (
    <div
      class="rows copy-groups"
      data-rows
      tabIndex={-1}
      ref={box}
      role="group"
      aria-label={texts.duplicates}
      onScroll={(event) => {
        view.scrollTop = event.currentTarget.scrollTop;
      }}
    >
      {view.groups.value.map((group) => (
        <Group key={group.key} group={group} hasPlaylist={!view.playlistId} />
      ))}
    </div>
  );
}

function Group({ group, hasPlaylist }: { group: DuplicateGroup; hasPlaylist: boolean }) {
  const copies = group.copies.value;
  const [first] = copies;
  if (!first) return null;
  const { song } = first.entry;
  const isOneRecording = copies.every(({ entry }) => entry.song.videoId === song.videoId);
  const kind = isOneRecording ? texts.sameRecording : texts.differentVersions;
  return (
    <section>
      <div class="group">
        <b class="cut">{song.title}</b>
        <span class="cut">{[namesOf(song.artists), kind].filter(Boolean).join(" · ")}</span>
        {group.ticked.value.size === copies.length && <span class="warning">{texts.noCopyStays}</span>}
      </div>
      {copies.map((copy) => (
        <CopyRow
          key={rowKeyOf(copy)}
          copy={copy}
          group={group}
          hasPlaylist={hasPlaylist}
          isSuggested={copy === first && group.isCompared.value}
        />
      ))}
    </section>
  );
}

type CopyRowProps = { copy: Copy; group: DuplicateGroup; hasPlaylist: boolean; isSuggested: boolean };

/** One copy. A click ticks it, a double click plays it and then the other copies, to compare them by ear. */
function CopyRow({ copy, group, hasPlaylist, isSuggested }: CopyRowProps) {
  const { playlists, albums, player, playSongs } = useApp();
  const { openSongMenu } = useMenus();
  const { playlistId, entry, number } = copy;
  const { song } = entry;
  const title = playlists.playlist(playlistId).value.playlist?.title ?? "";
  const place = hasPlaylist ? texts.placeInPlaylist(title, number) : texts.placeInList(number);
  const album = song.album?.id ? albums.album(song.album.id).value.album : null;
  const release = [song.title, song.album?.name].filter(Boolean).join(" · ");
  const isPlaying = player.song.value?.videoId === song.videoId;
  const play = () => {
    const songs = group.copies.value.map((each) => each.entry.song);
    playSongs(songs, group.copies.value.indexOf(copy), texts.duplicates);
  };
  return (
    <label
      class={`small-row ${isPlaying ? "current" : ""} ${song.isAvailable ? "" : "not-available"}`}
      tabIndex={-1}
      data-row="copy"
      onMouseDown={focusRow}
      onDblClick={(event) => !isOnControl(event) && play()}
      onContextMenu={(event) => openSongMenu(event, song, play, { own: { playlistId, entries: [entry] } })}
    >
      <input
        type="checkbox"
        aria-label={texts.removeNamedFrom(song.title, title)}
        checked={group.ticked.value.has(copy)}
        // Until then the rows can still change places under the pointer, or be gone on YouTube Music.
        disabled={!group.canTick.value}
        onChange={() => group.toggle(copy)}
      />
      <Cover address={song.cover} />
      <span class="main cut" title={`${place} · ${release}`}>
        {place}
        <span class="by">{release}</span>
      </span>
      {isSuggested && (
        <span class="suggested" title={texts.suggestedToKeepHint}>
          {texts.suggestedToKeep}
        </span>
      )}
      <PlayButton title={song.title} play={play} />
      <span class="side release-facts">{[album?.kind, album?.year].filter(Boolean).join(" · ")}</span>
      <span class="side">{song.seconds !== null && clock(song.seconds)}</span>
    </label>
  );
}
