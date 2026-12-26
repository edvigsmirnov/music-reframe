import { useApp } from "../../state/app.ts";
import type { OpenDetail } from "../../state/right-side.ts";
import { texts } from "../../texts/texts.ts";
import { ArtistLinks, namesOf } from "../links.tsx";
import { Notice } from "../list/list-states.tsx";
import { Card, PlaceActions, SongRow } from "../small-rows.tsx";
import { AddMissing } from "./add-missing.tsx";
import { Waiting } from "./detail-parts.tsx";

export function AlbumDetail({ open }: { open: OpenDetail }) {
  const { albums, playSongs, isSignedIn, menu } = useApp();
  const { id } = open.detail;
  const { album, problem } = albums.album(id).value;
  if (!album) return <Waiting problem={problem} retry={() => albums.open(id)} />;
  const { title, cover, artists, kind, year, songs } = album;
  const seconds = songs.reduce((sum, song) => sum + (song.seconds ?? 0), 0);
  const facts = [kind ?? texts.kinds.album, year, texts.songs(songs.length), texts.duration(seconds)];
  return (
    <>
      <Card
        title={title}
        cover={cover}
        facts={
          <>
            <ArtistLinks artists={artists} />
            <div>{facts.filter(Boolean).join(" · ")}</div>
          </>
        }
      />
      <PlaceActions place={{ kind: "album", id }} title={title} isEmpty={!songs.length}>
        <AddMissing releases={[album]} />
        {isSignedIn && songs.length > 0 && (
          <button type="button" class="pill" onClick={(event) => menu.pickPlaylist(songs, { event })}>
            {texts.addToAnother}
          </button>
        )}
      </PlaceActions>
      <Notice problem={problem} isComplete retry={() => albums.read(id)} />
      {songs.map((song, index) => (
        <SongRow
          key={`${song.videoId}#${index}`}
          song={song}
          track={index + 1}
          hasArtists={namesOf(song.artists) !== namesOf(artists)}
          play={() => playSongs(songs, index, title, { kind: "album", id })}
        />
      ))}
    </>
  );
}
