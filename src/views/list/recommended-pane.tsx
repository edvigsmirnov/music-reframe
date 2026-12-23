import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import type { PartState } from "../../library/recommendations.ts";
import { isFixedBlock } from "../../rules/blocks.ts";
import { useApp } from "../../state/app.ts";
import type { Block, RecommendedView } from "../../state/recommended-view.ts";
import { toggled } from "../../state/settings.ts";
import { texts } from "../../texts/en.ts";
import type { Shelf } from "../../youtube/shelves.ts";
import type { Found } from "../../youtube/types.ts";
import { Empty, IconButton } from "../common.tsx";
import { FoundRows } from "../small-rows.tsx";
import { Head, RowSizeButton } from "./list-head.tsx";
import { LoadingRows, Notice, Unreadable } from "./list-states.tsx";

/** How many items a shelf shows until it is unfolded; it fills whole lines of two, three and four columns. */
const FEW = 12;

const titleOf = ({ id, title }: Block) => (isFixedBlock(id) ? texts.blocks[id] : title || texts.artistRow);

/** What YouTube Music suggests, as blocks the user shows, hides and orders. */
export function RecommendedPane({ view }: { view: RecommendedView }) {
  const { settings, recommendations } = useApp();
  const isLarge = settings.largeRowLists.value.includes("recommended");
  const { content, problem } = recommendations.part("home").value;
  return (
    <main class={`list ${isLarge ? "large" : ""}`}>
      {content && <Notice problem={problem} isComplete retry={() => view.read()} />}
      <RecommendedHead view={view} />
      <RecommendedBody view={view} />
    </main>
  );
}

function RecommendedHead({ view }: { view: RecommendedView }) {
  const { menu } = useApp();
  const isChoosing = view.isChoosing.value;
  return (
    <Head title={texts.pages.recommended} facts={isChoosing && <div class="meta cut">{texts.chooseBlocksHint}</div>}>
      <button
        type="button"
        class={`pill ${isChoosing ? "main" : ""}`}
        onClick={() => {
          view.isChoosing.value = !isChoosing;
        }}
      >
        {isChoosing ? texts.done : texts.chooseBlocks}
      </button>
      {!isChoosing && <RowSizeButton group="recommended" />}
      <IconButton
        icon="more"
        label={texts.pageMenu}
        onClick={(event) =>
          menu.open(event, [{ heading: texts.pages.recommended }, { label: texts.readAgain, run: () => view.read() }])
        }
      />
    </Head>
  );
}

function RecommendedBody({ view }: { view: RecommendedView }) {
  const { content, problem } = useApp().recommendations.part("home").value;
  if (!content && problem) return <Unreadable problem={problem} retry={() => view.read()} />;
  if (!content || !view.blocks.value.length) return <LoadingRows />;
  if (view.isChoosing.value) return <BlockChooser view={view} />;
  if (!view.shown.value.length) return <Empty>{texts.allBlocksHidden}</Empty>;
  return <Blocks key={view} view={view} />;
}

function Blocks({ view }: { view: RecommendedView }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = view.scrollTop;
  }, []);
  return (
    <div
      class="rows library-rows blocks"
      data-rows
      tabIndex={-1}
      ref={box}
      role="group"
      aria-label={texts.pages.recommended}
      onScroll={(event) => {
        view.scrollTop = event.currentTarget.scrollTop;
      }}
    >
      {view.shown.value.map((block) => (
        <BlockBody key={block.id} view={view} block={block} />
      ))}
    </div>
  );
}

function BlockBody({ view, block }: { view: RecommendedView; block: Block }) {
  if (block.id === "releases") return <ReleasesBlock view={view} block={block} />;
  if (block.id === "moods") return <MoodsBlock view={view} block={block} />;
  if (block.id === "charts") return <ChartsBlock view={view} block={block} />;
  // A row the home page lacks today keeps its place in the list of blocks only.
  if (!block.shelves.length) return null;
  return (
    <BlockSection view={view} block={block}>
      <Shelves view={view} block={block} shelves={block.shelves} />
    </BlockSection>
  );
}

type BlockProps = { view: RecommendedView; block: Block };

function BlockSection({ view, block, children }: BlockProps & { children: ComponentChildren }) {
  const { messages } = useApp();
  const title = titleOf(block);
  const hide = () => {
    const before = view.choices;
    view.setShown(block.id, false);
    messages.say(texts.blockHidden(title), { label: texts.undo, run: () => view.restore(before) });
  };
  return (
    <section class="block" aria-label={title}>
      <div class="block-head">
        <h2 class="cut" title={title}>
          {title}
        </h2>
        {block.isNew && <span class="new">{texts.newBlock}</span>}
        <span class="spacer" />
        {block.isNew && (
          <button type="button" class="pill" onClick={() => view.setShown(block.id, true)}>
            {texts.keep}
          </button>
        )}
        <button
          type="button"
          class={block.isNew ? "pill" : "text-button hide-block"}
          aria-label={texts.hideNamed(title)}
          onClick={hide}
        >
          {texts.hide}
        </button>
      </div>
      {children}
    </section>
  );
}

/** Shelves with their own titles, where these say more than the title of the block. */
const Shelves = ({ view, block, shelves }: BlockProps & { shelves: Shelf[] }) =>
  shelves.map(({ title, found }) => (
    <ShelfRows key={title} view={view} title={title} hasTitle={title !== titleOf(block)} found={found} />
  ));

type ShelfRowsProps = { view: RecommendedView; title: string; hasTitle: boolean; found: Found[] };

function ShelfRows({ view, title, hasTitle, found }: ShelfRowsProps) {
  const isUnfolded = view.unfolded.value.includes(title);
  return (
    <>
      {hasTitle && <h3 class="rows-heading">{title}</h3>}
      <div class="block-items">
        <FoundRows hasArtistsBelow source={title} found={isUnfolded ? found : found.slice(0, FEW)} />
      </div>
      {found.length > FEW && (
        <button
          type="button"
          class="text-button unfold-shelf"
          onClick={() => {
            view.unfolded.value = toggled(view.unfolded.value, title);
          }}
        >
          {isUnfolded ? texts.showFewer : texts.allOf(found.length)}
        </button>
      )}
    </>
  );
}

/** The newest releases; all of them stand on their own page. */
function ReleasesBlock({ view, block }: BlockProps) {
  const { newReleases, openList } = useApp();
  const releases = newReleases.releases.value;
  if (!releases.length) return null;
  return (
    <BlockSection view={view} block={block}>
      <div class="block-items">
        <FoundRows
          source={titleOf(block)}
          found={releases.slice(0, FEW).map(({ album }) => ({ kind: "album", album }))}
        />
      </div>
      {releases.length > FEW && (
        <button
          type="button"
          class="text-button unfold-shelf"
          onClick={() => openList({ kind: "page", id: "releases" })}
        >
          {texts.allOf(releases.length)}
        </button>
      )}
    </BlockSection>
  );
}

function ChartsBlock({ view, block }: BlockProps) {
  const { recommendations } = useApp();
  useEffect(() => {
    recommendations.open("charts");
  }, []);
  const { content, problem } = recommendations.part("charts").value;
  return (
    <BlockSection view={view} block={block}>
      {content ? (
        <Shelves view={view} block={block} shelves={content} />
      ) : (
        <PartWaiting problem={problem} retry={() => recommendations.read("charts")} />
      )}
    </BlockSection>
  );
}

/** A mood opens its playlists on the right. */
function MoodsBlock({ view, block }: BlockProps) {
  const { recommendations, openDetail, right } = useApp();
  useEffect(() => {
    recommendations.open("moods");
  }, []);
  const { content, problem } = recommendations.part("moods").value;
  return (
    <BlockSection view={view} block={block}>
      {content ? (
        content.map(({ title, moods }) => (
          <div key={title} class="actions" role="group" aria-label={title}>
            {moods.map(({ name, params }) => (
              <button
                key={params}
                type="button"
                class={`pill ${right.isOpen({ kind: "mood", id: params }) ? "on" : ""}`}
                onClick={() => openDetail({ kind: "mood", id: params })}
              >
                {name}
              </button>
            ))}
          </div>
        ))
      ) : (
        <PartWaiting problem={problem} retry={() => recommendations.read("moods")} />
      )}
    </BlockSection>
  );
}

function PartWaiting({ problem, retry }: { problem: PartState<unknown>["problem"]; retry: () => void }) {
  if (!problem) return <p class="block-note">{texts.loading}…</p>;
  return (
    <p class="block-note">
      {problem === "changed" ? texts.detailChanged : texts.detailUnreachable}{" "}
      <button type="button" class="pill" onClick={retry}>
        {texts.tryAgain}
      </button>
    </p>
  );
}

/** All blocks with a tick for those the page shows. */
function BlockChooser({ view }: { view: RecommendedView }) {
  const blocks = view.blocks.value;
  return (
    <div class="rows" data-rows tabIndex={-1} role="group" aria-label={texts.chooseBlocks}>
      {blocks.map((block, index) => {
        const title = titleOf(block);
        const isAway = !isFixedBlock(block.id) && !block.shelves.length;
        return (
          <div key={block.id} class="small-row block-choice">
            <label class="main cut">
              <input
                type="checkbox"
                checked={block.isShown}
                onChange={(event) => view.setShown(block.id, event.currentTarget.checked)}
              />
              {title}
            </label>
            {block.isNew && <span class="new">{texts.newBlock}</span>}
            {isAway && <span class="side">{texts.notThereToday}</span>}
            <IconButton
              icon="arrowUp"
              label={texts.moveUp(title)}
              isDisabled={index === 0}
              onClick={() => view.move(block.id, -1)}
            />
            <IconButton
              icon="arrowDown"
              label={texts.moveDown(title)}
              isDisabled={index === blocks.length - 1}
              onClick={() => view.move(block.id, 1)}
            />
          </div>
        );
      })}
    </div>
  );
}
