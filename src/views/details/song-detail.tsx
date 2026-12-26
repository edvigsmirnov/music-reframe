import type { SongPart } from "../../library/song-details.ts";
import { useApp } from "../../state/app.ts";
import type { OpenDetail } from "../../state/right-side.ts";
import { texts } from "../../texts/texts.ts";
import { Choices, Empty } from "../common.tsx";
import { AlbumLink, ArtistLinks } from "../links.tsx";
import { Card } from "../small-rows.tsx";
import { Shelves, Waiting } from "./detail-parts.tsx";

const PARTS = (["lyrics", "credits", "related"] as const).map((part) => ({
  choice: part,
  label: texts.songParts[part],
}));
const VIEWS = { lyrics: LyricsView, credits: CreditsView, related: RelatedView };

type PartProps = { videoId: string };

/** The lyrics, the credits or the related music of one song. */
export function SongDetail({ open }: { open: OpenDetail }) {
  const { songDetails, settings } = useApp();
  const { id } = open.detail;
  const song = songDetails.song(id);
  const chosen: SongPart = settings.songPart.value;
  const Part = VIEWS[chosen];
  return (
    <>
      {song && (
        <Card
          title={song.title}
          cover={song.cover}
          facts={
            <>
              <ArtistLinks artists={song.artists} />
              {song.album && " · "}
              {song.album && <AlbumLink album={song.album} />}
            </>
          }
        />
      )}
      <div class="actions choices">
        <Choices
          choices={PARTS}
          chosen={chosen}
          onChoose={(part) => {
            settings.songPart.value = part;
          }}
        />
      </div>
      <Part key={id} videoId={id} />
    </>
  );
}

function LyricsView({ videoId }: PartProps) {
  const { songDetails } = useApp();
  const { content, problem } = songDetails.part(videoId, "lyrics").value;
  if (content === undefined) return <Waiting problem={problem} retry={() => songDetails.open(videoId, "lyrics")} />;
  if (content === null) return <Empty>{texts.noLyrics}</Empty>;
  return (
    <div class="lyrics">
      <p>{content.text}</p>
      {content.source && <p class="muted">{content.source}</p>}
    </div>
  );
}

function CreditsView({ videoId }: PartProps) {
  const { songDetails } = useApp();
  const { content, problem } = songDetails.part(videoId, "credits").value;
  if (!content) return <Waiting problem={problem} retry={() => songDetails.open(videoId, "credits")} />;
  if (!content.length) return <Empty>{texts.noCredits}</Empty>;
  return (
    <dl class="credits">
      {content.map(({ role, names }) => (
        <>
          <dt>{role}</dt>
          {names.map((name) => (
            <dd key={name}>{name}</dd>
          ))}
        </>
      ))}
    </dl>
  );
}

function RelatedView({ videoId }: PartProps) {
  const { songDetails } = useApp();
  const { content, problem } = songDetails.part(videoId, "related").value;
  if (!content) return <Waiting problem={problem} retry={() => songDetails.open(videoId, "related")} />;
  if (!content.length) return <Empty>{texts.noRelated}</Empty>;
  return <Shelves shelves={content} />;
}
