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

  // Stands before the effect that moves the focus into the menu, and gives it back when the menu closes.
  useLayoutEffect(() => {
    const element = box.current;
    const screen = element?.getRootNode() as ShadowRoot | undefined;
    const focused = screen?.activeElement;
    // After a click on a button the keys belong to the row around it, not to the button.
    const goal = focused?.matches(":focus-visible") ? focused : focused?.closest("[tabindex]");
    return () => {
      // An entry can have moved the focus on, for example into a dialog.
      const hasMovedOn = screen?.activeElement && !element?.contains(screen.activeElement);
      if (!hasMovedOn && goal instanceof HTMLElement) goal.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    // What the user types can add a row.
    const observer = new ResizeObserver(() => place(element, open));
    observer.observe(element);
    place(element, open);
    element.querySelector<HTMLElement>("input, button")?.focus({ focusVisible: false } as FocusOptions);
    return () => observer.disconnect();
  }, [open]);

  return (
    <>
      <div
        class="menu-ground"
        role="presentation"
        onMouseDown={(event) => {
          // The press would take the focus away from where the menu gives it back.
          event.preventDefault();
          menu.close();
        }}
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

/**
 * Puts the menu where it was asked for, but inside the window. YouTube's video is drawn over our screen, so a menu in its
 * columns ends above it or, when it is too high for that, stands to its right.
 */
function place(menu: HTMLElement, { x, y }: OpenMenu) {
  const { offsetWidth: width, offsetHeight: height } = menu;
  const inside = (wanted: number, size: number, limit: number) =>
    Math.max(EDGE_PX, Math.min(wanted, limit - size - EDGE_PX));
  let left = inside(x, width, innerWidth);
  let bottomLimit = innerHeight;
  const video = (menu.getRootNode() as ParentNode).querySelector(".video-tile")?.getBoundingClientRect();
  if (video && left < video.right && left + width > video.left) {
    if (height + 2 * EDGE_PX <= video.top) bottomLimit = video.top;
    else left = inside(video.right + EDGE_PX, width, innerWidth);
  }
  menu.style.left = `${left}px`;
  menu.style.top = `${inside(y, height, bottomLimit)}px`;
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
