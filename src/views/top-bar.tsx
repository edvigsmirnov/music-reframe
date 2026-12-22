import { useApp } from "../state/app.ts";
import { TEXT_SCALES } from "../state/settings.ts";
import { texts } from "../texts/en.ts";
import { AccountButton } from "./account-button.tsx";
import { IconButton } from "./common.tsx";
import { SearchBox } from "./search-box.tsx";

export function TopBar() {
  const { right, menu, dialog, showNormalPage } = useApp();
  return (
    <header class="topbar">
      <span class="brand">{texts.brand}</span>
      <SearchBox />
      <span class="spacer" />
      <TextSize />
      <button
        type="button"
        class="text-button toggle-right"
        onClick={() => {
          right.isShown.value = !right.isShown.value;
        }}
      >
        {texts.rightColumn}
      </button>
      <button type="button" class="text-button" title={texts.normalPageHint} onClick={() => showNormalPage()}>
        {texts.normalPage}
      </button>
      <IconButton
        icon="settings"
        label={texts.settings}
        onClick={() => {
          dialog.value = "settings";
        }}
      />
      <IconButton
        icon="more"
        label={texts.more}
        onClick={(event) =>
          menu.open(event, [
            {
              label: texts.keyboardShortcuts,
              run: () => {
                dialog.value = "keys";
              },
            },
          ])
        }
      />
      <AccountButton />
    </header>
  );
}

function TextSize() {
  const { settings, messages } = useApp();
  const step = TEXT_SCALES.indexOf(settings.textScale.value);
  const change = (offset: number) => {
    const scale = TEXT_SCALES[step + offset];
    if (!scale) return;
    settings.textScale.value = scale;
    messages.say(texts.textSize(Math.round(scale * 100)));
  };
  const button = (label: string, sign: string, offset: number) => (
    <button
      type="button"
      class="icon"
      title={label}
      aria-label={label}
      disabled={!TEXT_SCALES[step + offset]}
      onClick={() => change(offset)}
    >
      {sign}
    </button>
  );
  return (
    <span class="text-size">
      {button(texts.smallerText, "A−", -1)}
      {button(texts.largerText, "A+", 1)}
    </span>
  );
}
