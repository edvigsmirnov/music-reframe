import type { Signal } from "@preact/signals";
import type { ComponentChildren } from "preact";
import { LIBRARY_SECTIONS, LIKED_MUSIC, type LibrarySection, type PageName, type Place } from "../../rules/places.ts";
import { useApp } from "../../state/app.ts";
import type { LibraryView } from "../../state/library-view.ts";
import type { ListView } from "../../state/list-view.ts";
import { toggled } from "../../state/settings.ts";
import { texts } from "../../texts/texts.ts";
import { Choices, IconButton } from "../common.tsx";
import { DuplicatesButton } from "../duplicates-button.tsx";
import { Icon } from "../icon.tsx";
import { ArtistLinks, namesOf } from "../links.tsx";
import { useMenus } from "../menus.ts";

/** Lists that share a row size: all lists of songs, the albums and artists of the library, each page, and duplicates. */
export type RowSizeGroup = "songs" | "library" | PageName | "duplicates";

type HeadProps = { title: string; facts: ComponentChildren; children: ComponentChildren };

/** The ways back, the title and the controls of what the middle shows. */
export function Head({ title, facts, children }: HeadProps) {
  const { lists } = useApp();
  return (
    <div class="list-head">
      <span class="history-buttons">
        <IconButton icon="left" label={texts.back} isDisabled={!lists.canGoBack.value} onClick={() => lists.back()} />
        <IconButton
          icon="right"
          label={texts.forward}
          isDisabled={!lists.canGoForward.value}
          onClick={() => lists.forward()}
        />
      </span>
      <div class="titles cut">
        <h1 class="cut" title={title}>
          {title}
        </h1>
        {facts}
      </div>
      {children}
    </div>
  );
}

const FilterField = ({ filter }: { filter: Signal<string> }) => (
  <input
    type="search"
    class="song-filter"
    placeholder={texts.filter}
    aria-label={texts.filterSongs}
    value={filter.value}
    onInput={(event) => {
      filter.value = event.currentTarget.value;
    }}
  />
);

export function RowSizeButton({ group }: { group: RowSizeGroup }) {
  const { settings } = useApp();
  const isLarge = settings.largeRowLists.value.includes(group);
  return (
    <IconButton
      icon="rows"
      label={isLarge ? texts.largeRows : texts.denseRows}
      isOn={isLarge}
      onClick={() => {
        settings.largeRowLists.value = toggled(settings.largeRowLists.value, group);
      }}
    />
  );
}

export function ListHead({ view }: { view: ListView }) {
  const { playView, shuffleView } = useApp();
  const { openPlaceMenu, openLibraryMenu } = useMenus();
  const { place, list, content, filter } = view;
  const { playlist, isComplete } = content.value;
  const title = place.kind === "library" ? texts.library : (playlist?.title ?? "");
  const readAgain = () => list.read();
  const openMenu = (event: MouseEvent) =>
    place.kind === "library" ? openLibraryMenu(event, readAgain) : openPlaceMenu(event, place, title, readAgain);
  return (
    <Head title={title} facts={<Facts view={view} />}>
      {playlist && (
        <>
          <button type="button" class="pill main" disabled={!playlist.entries.length} onClick={() => playView(view)}>
            <Icon name="play" />
            {texts.play}
          </button>
          <button type="button" class="pill" disabled={!playlist.entries.length} onClick={() => shuffleView(view)}>
            {texts.shuffle}
          </button>
          {isComplete &&
            (view.sort.value ? <SaveSortingButton view={view} /> : <DuplicatesButton playlist={playlist} />)}
          <span class="list-tools">
            <FilterField filter={filter} />
            <RowSizeButton group="songs" />
            <IconButton icon="more" label={texts.menuOf(place.kind)} onClick={openMenu} />
          </span>
        </>
      )}
    </Head>
  );
}

/** Gives an own playlist the order it is sorted in; nothing while the years for a sorting by year are still read. */
function SaveSortingButton({ view }: { view: ListView }) {
  const { editing, editableView } = useApp();
  const sort = view.sort.value;
  if (!sort || view.yearProgress.value || editableView.value !== view) return null;
  const save = async () => {
    const order = view.sortedIds();
    const isSaved = order && (await editing.saveSorting(view.place.id, order, sort));
    // Only now, so the rows stay where they are all the time.
    if (isSaved && view.sort.value === sort) view.sort.value = null;
  };
  return (
    <button type="button" class="pill on" title={texts.saveSortingHint} onClick={save}>
      {texts.saveSorting}
    </button>
  );
}

/** The head of the library's albums or artists. */
export function LibraryHead({ view }: { view: LibraryView }) {
  const { openLibraryMenu } = useMenus();
  const { places, isComplete } = view.content.value;
  const count = places && texts.places(view.place.id === "albums" ? "album" : "artist", places.length);
  const facts = count && (isComplete ? count : texts.readSoFar(count));
  return (
    <Head title={texts.library} facts={<div class="meta">{facts ?? "\u00a0"}</div>}>
      {places && (
        <>
          <FilterField filter={view.filter} />
          <RowSizeButton group="library" />
          <IconButton
            icon="more"
            label={texts.menuOf("library")}
            onClick={(event) => openLibraryMenu(event, view.read)}
          />
        </>
      )}
    </Head>
  );
}

const SECTION_CHOICES = LIBRARY_SECTIONS.map((section) => ({
  choice: section,
  label: texts.librarySections[section],
}));

/** Leads from one section of the library to another. */
export function SectionChoices({ chosen }: { chosen: LibrarySection }) {
  const { openList } = useApp();
  return (
    <div class="list-sections choices">
      <Choices
        choices={SECTION_CHOICES}
        chosen={chosen}
        onChoose={(section) => openList({ kind: "library", id: section } as Place)}
      />
    </div>
  );
}

function Facts({ view }: { view: ListView }) {
  const { playlist, isComplete } = view.content.value;
  const years = view.yearProgress.value;
  if (!playlist) return <div class="meta">{"\u00a0"}</div>;
  const count = texts.songs(playlist.entries.length);
  const facts = [
    isComplete ? count : texts.readSoFar(count),
    isComplete && texts.duration(view.totalSeconds.value),
    view.place.kind === "playlist" &&
      (playlist.id === LIKED_MUSIC ? texts.likedNote : !playlist.isOwn && texts.readOnly),
    playlist.collaborators && texts.sharedPlaylist(playlist.collaborators),
    view.place.kind === "library" && view.place.id === "history" && texts.historyOrder,
    years && texts.yearProgress(years.known, years.total),
  ];
  const line = facts.filter(Boolean).join(" · ");
  return (
    <div class="meta cut" title={line}>
      <PlaceFacts view={view} />
      {line}
    </div>
  );
}

/** What an album or an artist is, before the facts every list has. */
function PlaceFacts({ view: { place } }: { view: ListView }) {
  const { albums } = useApp();
  if (place.kind === "artist") return <>{`${texts.kinds.artist} · `}</>;
  const album = place.kind === "album" && albums.album(place.id).value.album;
  if (!album) return null;
  return (
    <span title={namesOf(album.artists)}>
      <ArtistLinks artists={album.artists} />
      {` · ${[album.kind ?? texts.kinds.album, album.year].filter(Boolean).join(" · ")} · `}
    </span>
  );
}
