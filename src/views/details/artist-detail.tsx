import { useSignalEffect } from "@preact/signals";
import { useApp } from "../../state/app.ts";
import type { OpenDetail } from "../../state/right-side.ts";
import { toggled } from "../../state/settings.ts";
import { texts } from "../../texts/en.ts";
import type { AlbumInfo, Artist } from "../../youtube/types.ts";
import { Choices, IconButton } from "../common.tsx";
import { Icon } from "../icon.tsx";
import { Notice } from "../list/list-states.tsx";
import { Card, PlaceActions, PlaceRow, SongRow } from "../small-rows.tsx";
import { Group, Waiting } from "./details-pane.tsx";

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

function Release({ release, open }: { release: AlbumInfo; open: OpenDetail }) {
  const { settings, albums, presence } = useApp();
  const { id, title, cover, year, playlistId } = release;
  // Only an album whose songs were read already can be compared with the open playlist.
  const songs = albums.album(id).value.album?.songs ?? [];
  const here = songs.filter((song) => presence.value(song) !== null).length;
  const isUnfolded = settings.areReleasesUnfolded.value !== open.toggledReleases.value.includes(id);
  return (
    <>
      <PlaceRow
        place={{ kind: "album", id }}
        title={title}
        cover={cover}
        playlistId={playlistId}
        facts={[year, kindOf(release), here > 0 && texts.songsHere(here, songs.length)].filter(Boolean).join(" · ")}
        before={
          <IconButton
            icon={isUnfolded ? "down" : "right"}
            kind="fold"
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
