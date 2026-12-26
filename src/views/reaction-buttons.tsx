import { useComputed, useSignal } from "@preact/signals";
import { useApp } from "../state/app.ts";
import { texts } from "../texts/texts.ts";
import type { Song } from "../youtube/types.ts";
import { Icon } from "./icon.tsx";

/** Likes a song or takes the like away. Nobody signed in has no likes, so it is left out then. */
export function HeartButton({ song }: { song: Song }) {
  const { isSignedIn, reactions } = useApp();
  const isLiked = reactions.likeOf(song) === "like";
  /** Set by a click only, so hearts that scroll into view stand still. */
  const motion = useSignal<"" | "beat" | "let-go">("");
  if (!isSignedIn) return <span />;
  const label = isLiked ? texts.unlike : texts.like;
  return (
    <button
      type="button"
      class={`heart ${isLiked ? "liked" : ""} ${motion.value}`}
      tabIndex={-1}
      title={label}
      aria-label={texts.like}
      aria-pressed={isLiked}
      onClick={(event) => {
        event.stopPropagation();
        motion.value = isLiked ? "let-go" : "beat";
        reactions.toggleLike(song, "like");
      }}
      onAnimationEnd={() => {
        motion.value = "";
      }}
    >
      <Icon name="heart" />
    </button>
  );
}

/** Follows an artist or stops it; left out when nobody is signed in. */
export function FollowButton({ id, name }: { id: string; name: string }) {
  const { isSignedIn, reactions } = useApp();
  const isFollowed = useComputed(() => reactions.isFollowed(id)).value;
  if (!isSignedIn) return null;
  return (
    <button
      type="button"
      class={`pill follow ${isFollowed ? "on" : ""}`}
      title={isFollowed ? texts.unfollowNamed(name) : texts.followNamed(name)}
      aria-label={texts.followNamed(name)}
      aria-pressed={isFollowed}
      onClick={() => reactions.toggleFollowed(id, name)}
    >
      {isFollowed ? texts.following : texts.follow}
    </button>
  );
}
