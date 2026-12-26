import { textsTag } from "./texts/texts.ts";
import pageStyle from "./views/page.css";
import style from "./views/style.css";

const SHOWN_CLASS = "music-reframe-shown";
const VIDEO_CLASS = "music-reframe-video";
const PAGE_NOTICE_MS = 12_000;

/** Moves YouTube's own player, which page.css places by these four values, to a box of our screen. */
export function placeVideo(box: DOMRect | null) {
  const page = document.documentElement;
  page.classList.toggle(VIDEO_CLASS, box !== null);
  for (const side of ["left", "top", "width", "height"] as const)
    page.style.setProperty(`--music-reframe-video-${side}`, `${box?.[side] ?? 0}px`);
}

/** Whether a window of the page, such as its settings, stands above our screen and needs the keys. */
export const isPageWindowOpen = () => document.querySelector("tp-yt-iron-overlay-backdrop[opened]") !== null;

/** Our place over the page: a closed shadow root, so neither the page's styles nor ours reach the other. */
export function openScreen() {
  const host = document.createElement("music-reframe");
  // Screen readers and the choice of letter shapes follow it.
  host.lang = textsTag;
  const shadow = host.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(style);
  shadow.adoptedStyleSheets = [sheet];
  const root = document.createElement("div");
  root.className = "root";
  root.hidden = true;
  shadow.append(root);

  const hidePage = document.createElement("style");
  hidePage.textContent = pageStyle;
  document.documentElement.append(host, hidePage);

  let pageButton: HTMLButtonElement | null = null;
  let pageNotice: HTMLElement | null = null;

  return {
    root,
    shadow,
    get isShown() {
      return !root.hidden;
    },
    show(isShown: boolean) {
      root.hidden = !isShown;
      document.documentElement.classList.toggle(SHOWN_CLASS, isShown);
      if (!isShown) return;
      pageButton?.remove();
      pageNotice?.remove();
    },
    /** A button over the normal page that leads back to our screen. */
    offerWayBack(label: string, hint: string, goBack: () => void) {
      pageButton?.remove();
      pageButton = document.createElement("button");
      pageButton.className = "page-button";
      pageButton.textContent = label;
      pageButton.title = hint;
      pageButton.addEventListener("click", goBack);
      shadow.append(pageButton);
    },
    /** A line over the normal page that leaves by itself, or with that page. */
    sayOnPage(text: string) {
      pageNotice?.remove();
      const notice = document.createElement("p");
      notice.className = "page-notice";
      notice.role = "status";
      notice.textContent = text;
      shadow.append(notice);
      pageNotice = notice;
      setTimeout(() => notice.remove(), PAGE_NOTICE_MS);
    },
  };
}
export type Screen = ReturnType<typeof openScreen>;
