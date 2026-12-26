import { useSignalEffect } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { isAnswered } from "../../library/albums.ts";
import { useApp } from "../../state/app.ts";
import type { OpenDetail } from "../../state/right-side.ts";
import { toggled } from "../../state/settings.ts";
import { texts } from "../../texts/texts.ts";
import type { AlbumInfo, Artist } from "../../youtube/types.ts";
import { Choices, IconButton } from "../common.tsx";
import { Icon } from "../icon.tsx";
import { Notice } from "../list/list-states.tsx";
import { Card, PlaceActions, PlaceRow, SongRow } from "../small-rows.tsx";
import { AddMissing } from "./add-missing.tsx";
import { Group, Waiting } from "./detail-parts.tsx";

const ALL = "all";
const VIDEOS = "videos";

const kindOf = ({ kind }: AlbumInfo) => kind ?? texts.kinds.album;

export function ArtistDetail({ open }: { open: OpenDetail }) {
  const { artists, playSongs, openList } = useApp();
  const { id } = open.detail;
  const { artist, problem } = artists.artist(id).value;
  if (!artist) return <Waiting problem={problem} retry={() => artists.read(id)} />;
  const { name, cover, facts, topSongs, similar } = artist;
  return (
    <>
      <Card title={name} cover={cover} facts={facts} isRound />
      <PlaceActions place={{ kind: "artist", id }} title={name} isEmpty={!topSongs.length} />
      {topSongs.length > 0 && (
        <Group title={texts.topSongs}>
          <button type="button" class="text-button" onClick={() => openList({ kind: "artist", id })}>
            {texts.allSongs}
          </button>
        </Group>
      )}
      {topSongs.map((song, index) => (
        <SongRow
          key={song.videoId}
          song={song}
          hasCover
          hasArtists={song.artists.length > 1}
          play={() => playSongs(topSongs, index, name)}
        />
      ))}
      <Releases artist={artist} open={open} />
      {similar.length > 0 && <Group title={texts.similarArtists} />}
      {similar.map((each) => (
        <PlaceRow
          key={each.id}
          place={{ kind: "artist", id: each.id }}
          title={each.name}
          cover={each.cover}
          facts={each.facts}
        />
      ))}
    </>
  );
}

/** The releases by kind and year, or the videos. */
function Releases({ artist, open }: { artist: Artist; open: OpenDetail }) {
  const { artists, settings, playSongs } = useApp();
  const { areReleasesUnfolded, areNewestReleasesFirst } = settings;
  const { isComplete, problem } = artists.artist(artist.id).value;
  const kinds = [...new Set(artist.releases.map(kindOf))];
  const choices = [
    { choice: ALL, label: texts.all },
    ...kinds.map((kind) => ({ choice: kind, label: kind })),
    ...(artist.videos.length ? [{ choice: VIDEOS, label: texts.videos }] : []),
  ];
  if (choices.length === 1) return null;
  const wanted = open.chosenKind.value;
  const chosen = choices.some(({ choice }) => choice === wanted) && wanted !== null ? wanted : ALL;
  const direction = areNewestReleasesFirst.value ? -1 : 1;
  const releases = artist.releases
    .filter((release) => chosen === ALL || kindOf(release) === chosen)
    .toSorted((a, b) => direction * ((a.year ?? 0) - (b.year ?? 0)));
  const unfoldAll = (isUnfolded: boolean) => {
    areReleasesUnfolded.value = isUnfolded;
    open.toggledReleases.value = [];
  };
  return (
    <>
      <Group title={texts.releases}>
        {chosen !== VIDEOS && !problem && !isComplete && <span>{texts.loading}…</span>}
      </Group>
      <div class="actions">
        <Choices
          choices={choices}
          chosen={chosen}
          onChoose={(kind) => {
            open.chosenKind.value = kind;
          }}
        />
      </div>
      {chosen === VIDEOS ? (
        artist.videos.map((video, index) => (
          <SongRow
            key={video.videoId}
            song={video}
            hasCover
            hasArtists
            play={() => playSongs(artist.videos, index, texts.videosOf(artist.name))}
          />
        ))
      ) : (
        <>
          <div class="actions">
            <button type="button" class="pill" onClick={() => unfoldAll(!areReleasesUnfolded.value)}>
              <Icon name={areReleasesUnfolded.value ? "down" : "right"} />
              {areReleasesUnfolded.value ? texts.foldAll : texts.unfoldAll}
            </button>
            <button
              type="button"
              class="pill"
              title={texts.changeOrder}
              onClick={() => {
                areNewestReleasesFirst.value = !areNewestReleasesFirst.value;
              }}
            >
              {areNewestReleasesFirst.value ? texts.newestFirst : texts.oldestFirst}
            </button>
            <AddFromReleases releases={releases} isListed={isComplete || problem !== null} />
          </div>
          <Notice problem={problem} isComplete={isComplete} retry={() => artists.read(artist.id)} />
          {releases.map((release) => (
            <Release key={release.id} release={release} open={open} />
          ))}
        </>
      )}
    </>
  );
}

type AddFromReleasesProps = {
  /** The releases on screen. */
  releases: AlbumInfo[];
  /** False while more releases still arrive. */
  isListed: boolean;
};

/** Reads the songs of the releases while a playlist is open that they can be added to, and adds those it does not have. */
function AddFromReleases({ releases, isListed }: AddFromReleasesProps) {
  const { albums, editableView } = useApp();
  const isAdding = editableView.value !== null;
  const ids = releases.map(({ id }) => id);
  useEffect(() => {
    if (isAdding) albums.need(ids);
  }, [isAdding, ids.join()]);
  if (!isAdding) return null;

  const states = ids.map((id) => ({ id, state: albums.album(id).value }));
  const answered = states.filter(({ state }) => isAnswered(state));
  if (!isListed || answered.length < ids.length) {
    return <span class="side">{texts.checkingReleases(answered.length, ids.length)}</span>;
  }
  const unread = states.filter(({ state }) => !state.album).map(({ id }) => id);
  const readAgain = async () => {
    for (const id of unread) await albums.open(id);
  };
  return (
    <>
      <AddMissing releases={states.flatMap(({ state }) => state.album ?? [])} />
      {unread.length > 0 && (
        <button type="button" class="text-button" title={texts.tryAgain} onClick={readAgain}>
          {texts.releasesUnread(unread.length)}
        </button>
      )}
    </>
  );
}

function Release({ release, open }: { release: AlbumInfo; open: OpenDetail }) {
  const { settings, albums, presence } = useApp();
  const { id, title, cover, year, playlistId } = release;
  const { album } = albums.album(id).value;
  const songs = album?.songs ?? [];
  const here = songs.filter((song) => presence.value(song) !== null).length;
  const count = here > 0 ? texts.songsHere(here, songs.length) : album && texts.songs(songs.length);
  const isUnfolded = settings.areReleasesUnfolded.value !== open.toggledReleases.value.includes(id);
  return (
    <>
      <PlaceRow
        place={{ kind: "album", id }}
        title={title}
        cover={cover}
        playlistId={playlistId}
        facts={[year, kindOf(release), count].filter(Boolean).join(" · ")}
        after={album && <AddMissing releases={[album]} />}
        before={
          <IconButton
            icon={isUnfolded ? "down" : "right"}
            look="fold"
            label={isUnfolded ? texts.foldNamed(title) : texts.unfoldNamed(title)}
            onClick={() => {
              open.toggledReleases.value = toggled(open.toggledReleases.value, id);
            }}
          />
        }
      />
      {isUnfolded && <ReleaseSongs id={id} />}
    </>
  );
}

/** The songs of an unfolded release; they are asked for when they are first shown. */
function ReleaseSongs({ id }: { id: string }) {
  const { albums, playSongs } = useApp();
  const { album, problem } = albums.album(id).value;
  useSignalEffect(() => {
    albums.need([id]);
  });
  if (!album) {
    return (
      <div class="release-songs">
        {problem ? (
          <button type="button" class="text-button" onClick={() => albums.open(id)}>
            {texts.tryAgain}
          </button>
        ) : (
          <span class="side">{texts.loading}…</span>
        )}
      </div>
    );
  }
  return (
    <div class="release-songs">
      {album.songs.map((song, index) => (
        <SongRow
          key={`${song.videoId}#${index}`}
          song={song}
          track={index + 1}
          play={() => playSongs(album.songs, index, album.title, { kind: "album", id })}
        />
      ))}
    </div>
  );
}
