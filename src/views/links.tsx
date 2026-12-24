import type { ComponentChildren } from "preact";
import { addressOf, type MusicPlace } from "../rules/places.ts";
import { useApp } from "../state/app.ts";
import type { Named } from "../youtube/types.ts";

/** A name that opens its page in the right column. Its address opens the same place in another tab of the browser. */
export function PlaceLink({ place, children }: { place: MusicPlace; children: ComponentChildren }) {
  const { openDetail } = useApp();
  return (
    <a
      class="link"
      href={addressOf(place)}
      tabIndex={-1}
      draggable={false}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        event.stopPropagation();
        openDetail(place);
      }}
    >
      {children}
    </a>
  );
}

/** "A, B" with a link for each artist that has a page. */
export function ArtistLinks({ artists }: { artists: Named[] }) {
  return artists.map(({ id, name }, index) => (
    <>
      {index > 0 && ", "}
      {id ? <PlaceLink place={{ kind: "artist", id }}>{name}</PlaceLink> : name}
    </>
  ));
}

export function AlbumLink({ album }: { album: Named }) {
  return album.id ? <PlaceLink place={{ kind: "album", id: album.id }}>{album.name}</PlaceLink> : album.name;
}

export const namesOf = (artists: Named[]) => artists.map(({ name }) => name).join(", ");

/** A line of links that is cut at its end; the whole text shows on hover. */
export function CutLinks({
  title,
  look = "",
  children,
}: {
  title: string;
  /** A class of the style sheet. */
  look?: string;
  children: ComponentChildren;
}) {
  return (
    <span class={`cut ${look}`} title={title}>
      {children}
    </span>
  );
}

/** Whether the pointer is on something that acts by itself, so the row around it must not act too. */
export const isOnControl = (event: Event) => (event.target as Element).closest("button, a, input") !== null;
