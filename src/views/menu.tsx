import { useLayoutEffect, useRef } from "preact/hooks";
import { useApp } from "../state/app.ts";
import type { MenuEntry, OpenMenu } from "../state/menu.ts";
import { Icon } from "./icon.tsx";
import { NameField } from "./name-field.tsx";
import { PlaylistPicker } from "./playlist-picker.tsx";

const EDGE_PX = 8;

export function MenuView() {
  const { menu } = useApp();
  return menu.current.value && <MenuBox open={menu.current.value} />;
}

function MenuBox({ open }: { open: OpenMenu }) {
  const { menu } = useApp();
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const inside = (place: number, size: number, limit: number) =>
      `${Math.max(EDGE_PX, Math.min(place, limit - size - EDGE_PX))}px`;
    element.style.left = inside(open.x, element.offsetWidth, innerWidth);
    element.style.top = inside(open.y, element.offsetHeight, bottomLimit(element));
    element.querySelector<HTMLElement>("input, button")?.focus({ focusVisible: false } as FocusOptions);
  }, [open]);

  return (
    <>
      <div
        class="menu-ground"
        role="presentation"
        onPointerDown={() => menu.close()}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div class="menu" role="menu" ref={box}>
        {"picking" in open && <PlaylistPicker picking={open.picking} />}
        {"naming" in open && <NameField naming={open.naming} />}
        {"entries" in open && open.entries.map((entry, index) => <Entry key={index} entry={entry} />)}
      </div>
    </>
  );
}

/** YouTube's video is drawn over our screen, so a menu in its columns ends above it. */
function bottomLimit(menu: HTMLElement): number {
  const video = (menu.getRootNode() as ParentNode).querySelector(".video-tile")?.getBoundingClientRect();
  const { left, right } = menu.getBoundingClientRect();
  return video && left < video.right && right > video.left ? video.top : innerHeight;
}

function Entry({ entry }: { entry: MenuEntry }) {
  const { menu } = useApp();
  if (entry === "line") return <hr />;
  if ("heading" in entry) {
    return (
      <div class="menu-label">
        {entry.heading}
        {entry.below && <div>{entry.below}</div>}
      </div>
    );
  }
  const run = () => {
    menu.close();
    entry.run();
  };
  return (
    <button type="button" role="menuitem" onClick={run}>
      {entry.label}
      {entry.isChosen && <Icon name="check" />}
    </button>
  );
}
