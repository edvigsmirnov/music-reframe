import { useLayoutEffect, useRef } from "preact/hooks";
import { useApp } from "../state/app.ts";

/** The place for YouTube's own player with its video and ads; there is none before the first song. */
export function VideoTile() {
  return useApp().player.song.value && <Tile />;
}

function Tile() {
  const { placeVideo } = useApp();
  const tile = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const place = () => placeVideo(tile.current?.getBoundingClientRect() ?? null);
    const observer = new ResizeObserver(place);
    if (tile.current) observer.observe(tile.current);
    // A change of the window's height moves the tile without a change of its size.
    addEventListener("resize", place);
    return () => {
      observer.disconnect();
      removeEventListener("resize", place);
      placeVideo(null);
    };
  }, [placeVideo]);

  return <div class="video-tile" ref={tile} />;
}
