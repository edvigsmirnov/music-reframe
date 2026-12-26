import { useApp } from "../../state/app.ts";
import type { OpenDetail } from "../../state/right-side.ts";
import { texts } from "../../texts/texts.ts";
import { Empty } from "../common.tsx";
import { Shelves, Waiting } from "./detail-parts.tsx";

/** The playlists of a mood or a genre. */
export function MoodDetail({ open }: { open: OpenDetail }) {
  const { recommendations } = useApp();
  const { id } = open.detail;
  const { content, problem } = recommendations.mood(id).value;
  if (!content) return <Waiting problem={problem} retry={() => recommendations.openMood(id)} />;
  if (!content.length) return <Empty>{texts.noMoodPlaylists}</Empty>;
  return <Shelves shelves={content} />;
}
