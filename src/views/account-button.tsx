import { useApp } from "../state/app.ts";
import { texts } from "../texts/texts.ts";

const SWITCH_ADDRESS = "https://www.youtube.com/channel_switcher";
const GOOGLE_ADDRESS = "https://myaccount.google.com/";
const SIGN_OUT_ADDRESS = "https://music.youtube.com/logout";

/** In a new tab, since leaving this one would stop the music. */
const openTab = (address: string) => window.open(address, "_blank", "noopener");

/** Who is signed in. Everything about the account happens on the pages of YouTube and Google. */
export function AccountButton() {
  const { account, isSignedIn, menu, showNormalPage, showPageSettings } = useApp();
  if (!isSignedIn) {
    return (
      <button type="button" class="pill main" title={texts.signInHint} onClick={() => showNormalPage()}>
        {texts.signIn}
      </button>
    );
  }
  if (!account.value) return <span class="account" />;
  const { name, handle, picture } = account.value;
  const openMenu = (event: MouseEvent) =>
    menu.open(event, [
      { heading: name, below: handle ?? undefined },
      "line",
      { label: texts.switchAccount, run: () => openTab(SWITCH_ADDRESS) },
      { label: texts.pageSettings, run: showPageSettings },
      { label: texts.googleAccount, run: () => openTab(GOOGLE_ADDRESS) },
      "line",
      { label: texts.signOut, run: () => location.assign(SIGN_OUT_ADDRESS) },
    ]);
  return (
    <button
      type="button"
      class="account"
      title={texts.accountOf(name)}
      aria-label={texts.accountOf(name)}
      onClick={openMenu}
    >
      {picture ? <img src={picture} alt="" /> : name[0]}
    </button>
  );
}
