import { useComputed, useSignalEffect } from "@preact/signals";
import { Fragment } from "preact";
import type { OwnSong } from "../../rules/matching.ts";
import { useApp } from "../../state/app.ts";
import type { OpenDetail } from "../../state/right-side.ts";
import { texts } from "../../texts/en.ts";
import { SEARCH_KINDS, type SearchKind } from "../../youtube/search.ts";
import type { Found, PlaylistInfo } from "../../youtube/types.ts";
import { Choices } from "../common.tsx";
import { FoundPlaceRow, idOfPlace, PlaceRow, SongRow } from "../small-rows.tsx";
import { Group, Waiting } from "./details-pane.tsx";

const ALL = "all";
/** With all kinds on screen each group shows this many. */
const FEW = 4;
/** The own library can hold thousands of matches; a better search helps more than a longer list. */
const MANY = 100;

const GROUP_TITLES: Record<SearchKind, string> = {
  ...texts.searchKinds,
  song: texts.songsElsewhere,
  playlist: texts.playlistsElsewhere,
};

/** Search results: the own library first, then YouTube Music. The open list stays where it is. */
export function SearchDetail({ open }: { open: OpenDetail }) {
  const { findOwn } = useApp();
  const typed = open.detail.id;
  const chosen = SEARCH_KINDS.find((kind) => kind === open.chosenKind.value) ?? null;
  const own = useComputed(() => findOwn(typed)).value;
  const choose = (kind: SearchKind | null) => {
    open.chosenKind.value = kind;
  };
  const choices = [
    { choice: ALL, label: texts.all },
    ...SEARCH_KINDS.map((kind) => ({ choice: kind, label: texts.searchKinds[kind] })),
  ];
  // The own parts on screen, so that a chosen kind without results says that nothing was found.
  const ownPlaylists = chosen === null || chosen === "playlist" ? own.playlists : [];
  const ownSongs = chosen === null || chosen === "song" ? own.songs : [];
  const hasOwn = ownPlaylists.length + ownSongs.length > 0;
  return (
    <>
      <div class="actions">
        <Choices
          choices={choices}
          chosen={chosen ?? ALL}
          onChoose={(choice) => choose(SEARCH_KINDS.find((kind) => kind === choice) ?? null)}
        />
      </div>
      <OwnPlaylists playlists={ownPlaylists} chosen={chosen} choose={choose} />
      <OwnSongs typed={typed} songs={ownSongs} chosen={chosen} choose={choose} />
      {chosen ? (
        <FoundOfKind key={chosen} typed={typed} kind={chosen} ownSongs={own.songs} hasOwn={hasOwn} />
      ) : (
        <FoundOfAllKinds typed={typed} ownSongs={own.songs} hasOwn={hasOwn} choose={choose} />
      )}
    </>
  );
}

type OwnPartProps = { chosen: SearchKind | null; choose: (kind: SearchKind) => void };

/** Leads from the first few to more of them; `showMore` is null once the kind is chosen, when no more can be shown. */
function MoreOwn({ count, shown, showMore }: { count: number; shown: number; showMore: (() => void) | null }) {
  if (count <= shown) return null;
  if (!showMore) return <span>{texts.firstOf(shown, count)}</span>;
  return (
    <button type="button" class="text-button" onClick={showMore}>
      {texts.allOf(count)}
    </button>
  );
}

function OwnPlaylists({ playlists, chosen, choose }: OwnPartProps & { playlists: PlaylistInfo[] }) {
  if (!playlists.length) return null;
  const shown = playlists.slice(0, chosen ? MANY : FEW);
  return (
    <>
      <Group title={texts.yourPlaylists}>
        <MoreOwn
          count={playlists.length}
          shown={shown.length}
          showMore={chosen === null ? () => choose("playlist") : null}
        />
      </Group>
      {shown.map(({ id, title, cover, songCount }) => (
        <PlaceRow
          key={id}
          place={{ kind: "playlist", id }}
          title={title}
          cover={cover}
          facts={songCount === null ? "" : texts.songs(songCount)}
        />
      ))}
    </>
  );
}

function OwnSongs({ typed, songs, chosen, choose }: OwnPartProps & { typed: string; songs: OwnSong[] }) {
  const { playSongs } = useApp();
  if (!songs.length) return null;
  const shown = songs.slice(0, chosen ? MANY : FEW);
  const play = (index: number) =>
    playSongs(
      songs.map(({ song }) => song),
      index,
      texts.searchSource(typed),
    );
  return (
    <>
      <Group title={texts.yourSongs}>
        <MoreOwn count={songs.length} shown={shown.length} showMore={chosen === null ? () => choose("song") : null} />
      </Group>
      {shown.map(({ song, playlistTitles }, index) => (
        <SongRow
          key={song.videoId}
          song={song}
          hasCover
          hasArtists
          note={texts.inPlaylists(playlistTitles)}
          play={() => play(index)}
        />
      ))}
    </>
  );
}

type FoundProps = { typed: string; ownSongs: OwnSong[]; hasOwn: boolean };

/** Songs that already stand among the own ones are left out. */
function withoutOwn(found: Found[], ownSongs: OwnSong[]): Found[] {
  const own = new Set(ownSongs.map(({ song }) => song.videoId));
  return found.filter((each) => !("song" in each && own.has(each.song.videoId)));
}

function FoundOfAllKinds({ typed, ownSongs, hasOwn, choose }: FoundProps & { choose: (kind: SearchKind) => void }) {
  const { search } = useApp();
  const { found, problem } = search.results(typed, null).value;
  if (!found) return <Waiting problem={problem} retry={() => search.open(typed, null)} />;
  const [best] = found;
  if (!best) return hasOwn ? null : <p class="empty">{texts.nothingFound(typed)}</p>;
  const others = withoutOwn(found.slice(1), ownSongs);
  return (
    <>
      <Group title={texts.bestResult} />
      <FoundRows typed={typed} found={[best]} />
      {SEARCH_KINDS.map((kind) => {
        const ofKind = others.filter((each) => each.kind === kind).slice(0, FEW);
        if (!ofKind.length) return null;
        return (
          <Fragment key={kind}>
            <Group title={GROUP_TITLES[kind]}>
              <button type="button" class="text-button" onClick={() => choose(kind)}>
                {texts.moreResults}
              </button>
            </Group>
            <FoundRows typed={typed} found={ofKind} />
          </Fragment>
        );
      })}
    </>
  );
}

function FoundOfKind({ typed, kind, ownSongs, hasOwn }: FoundProps & { kind: SearchKind }) {
  const { search } = useApp();
  useSignalEffect(() => {
    search.open(typed, kind);
  });
  const { found, next, problem } = search.results(typed, kind).value;
  if (!found) return <Waiting problem={problem} retry={() => search.open(typed, kind)} />;
  const others = kind === "song" ? withoutOwn(found, ownSongs) : found;
  if (!others.length && !next) return hasOwn ? null : <p class="empty">{texts.nothingFound(typed)}</p>;
  return (
    <>
      <Group title={GROUP_TITLES[kind]} />
      <FoundRows typed={typed} found={others} />
      {next && (
        <div class="actions more">
          <button type="button" class="pill" onClick={() => search.more(typed, kind)}>
            {problem ? texts.tryAgain : texts.moreResults}
          </button>
        </div>
      )}
    </>
  );
}

/** Rows of results. A song plays with the songs of the same rows after it. */
function FoundRows({ typed, found }: { typed: string; found: Found[] }) {
  const { playSongs } = useApp();
  const songs = found.flatMap((each) => ("song" in each ? [each.song] : []));
  return found.map((each) => {
    if ("song" in each) {
      const { song, facts, kind } = each;
      return (
        <SongRow
          key={`${kind} ${song.videoId}`}
          song={song}
          hasCover
          hasArtists={kind === "song"}
          note={kind === "video" ? facts : undefined}
          play={() => playSongs(songs, songs.indexOf(song), texts.searchSource(typed))}
        />
      );
    }
    return <FoundPlaceRow key={idOfPlace(each)} found={each} />;
  });
}
