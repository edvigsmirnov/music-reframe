import { useSignalEffect } from "@preact/signals";
import { useLayoutEffect, useRef } from "preact/hooks";
import type { Release } from "../../library/new-releases.ts";
import { type Age, ageOf, dayAt } from "../../rules/days.ts";
import { useApp } from "../../state/app.ts";
import type { ReleasesView } from "../../state/releases-view.ts";
import { texts } from "../../texts/en.ts";
import { Choices, Empty, IconButton } from "../common.tsx";
import { namesOf } from "../links.tsx";
import { PlaceRow } from "../small-rows.tsx";
import { Head, RowSizeButton } from "./list-head.tsx";
import { LoadingRows, Notice, Unreadable } from "./list-states.tsx";

const ALL = "all";
const AGES: Age[] = ["week", "month", "earlier"];

/** What the followed artists released lately, by date. */
export function ReleasesPane({ view }: { view: ReleasesView }) {
  const { settings, newReleases } = useApp();
  const isLarge = settings.largeRowLists.value.includes("releases");
  const readAll = () => newReleases.read({ isForAll: true });
  const problem = newReleases.problem.value;
  const hasReleases = newReleases.releases.value.length > 0;
  // Not only at the opening, since releases arrive while the page is open.
  useSignalEffect(() => view.takeUnseen());
  return (
    <main class={`list ${isLarge ? "large" : ""}`}>
      {hasReleases && <Notice problem={problem} isComplete retry={() => newReleases.read()} />}
      <ReleasesHead readAll={readAll} />
      {view.kinds.value.length > 1 && <KindChoices view={view} />}
      <ReleasesBody view={view} />
    </main>
  );
}

function ReleasesHead({ readAll }: { readAll: () => void }) {
  const { newReleases, menu } = useApp();
  const progress = newReleases.progress.value;
  const readAt = newReleases.lastReadAt.value;
  const facts = progress?.total
    ? texts.readingArtists(progress.done, progress.total)
    : readAt !== null && texts.artistsReadAt(new Date(readAt));
  return (
    <Head title={texts.pages.releases} facts={<div class="meta cut">{facts || "\u00a0"}</div>}>
      <RowSizeButton group="releases" />
      <IconButton
        icon="more"
        label={texts.pageMenu}
        onClick={(event) =>
          menu.open(event, [{ heading: texts.pages.releases }, { label: texts.readAgain, run: readAll }])
        }
      />
    </Head>
  );
}

const KindChoices = ({ view }: { view: ReleasesView }) => (
  <div class="list-sections choices">
    <Choices
      choices={[{ choice: ALL, label: texts.all }, ...view.kinds.value.map((kind) => ({ choice: kind, label: kind }))]}
      chosen={view.shownKind.value ?? ALL}
      onChoose={(choice) => {
        view.chosenKind.value = choice === ALL ? null : choice;
      }}
    />
  </div>
);

function ReleasesBody({ view }: { view: ReleasesView }) {
  const { newReleases, isSignedIn } = useApp();
  const problem = newReleases.problem.value;
  if (!isSignedIn) return <Empty>{texts.releasesSignedOut}</Empty>;
  if (newReleases.releases.value.length) return <ReleaseRows key={view} view={view} />;
  if (newReleases.progress.value) return <LoadingRows />;
  if (problem) return <Unreadable problem={problem} retry={() => newReleases.read()} />;
  return <Empty>{texts.noReleases}</Empty>;
}

function ReleaseRows({ view }: { view: ReleasesView }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = view.scrollTop;
  }, []);
  const today = dayAt(Date.now());
  const byAge = Map.groupBy(view.shown.value, ({ day }) => ageOf(day, today));
  return (
    <div
      class="rows library-rows"
      data-rows
      tabIndex={-1}
      ref={box}
      role="group"
      aria-label={texts.pages.releases}
      onScroll={(event) => {
        view.scrollTop = event.currentTarget.scrollTop;
      }}
    >
      {AGES.map((age) => {
        const releases = byAge.get(age);
        return (
          releases && (
            <section key={age}>
              <h2 class="rows-heading">{texts.ages[age]}</h2>
              {releases.map((release) => (
                <ReleaseRow key={release.album.id} release={release} isNew={view.newIds.value.has(release.album.id)} />
              ))}
            </section>
          )
        );
      })}
    </div>
  );
}

function ReleaseRow({ release: { album, day }, isNew }: { release: Release; isNew: boolean }) {
  const { id, title, cover, kind, artists } = album;
  return (
    <PlaceRow
      place={{ kind: "album", id }}
      title={title}
      cover={cover}
      facts={[namesOf(artists), kind].filter(Boolean).join(" · ")}
      after={
        <>
          {isNew && <span class="new">{texts.isNew}</span>}
          <time class="side" dateTime={day}>
            {texts.day(day)}
          </time>
        </>
      }
    />
  );
}
