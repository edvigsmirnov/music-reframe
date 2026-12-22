import { whenReady } from "./when-ready.ts";

type PageSettings = { get(name: string): unknown };

const pageSettings = () => (window as { ytcfg?: Partial<PageSettings> }).ytcfg;

/** The id by which the page itself keeps the data of accounts apart. */
export async function accountKey(): Promise<string | null> {
  const settings = await whenReady(() => {
    const found = pageSettings();
    return found?.get?.("INNERTUBE_CONTEXT") ? (found as PageSettings) : null;
  });
  if (!settings.get("LOGGED_IN")) return null;
  const key = settings.get("DATASYNC_ID");
  if (typeof key !== "string" || key === "") throw new Error("the page does not name the signed-in account");
  return key;
}
