import { findPart, need, part, picture, runsText } from "./answer.ts";
import type { Account } from "./types.ts";

/** The signed-in account, or null when nobody is signed in. */
export function readAccount(answer: unknown): Account | null {
  need(findPart(answer, "multiPageMenuRenderer"), "the account menu");
  const head = findPart(answer, "activeAccountHeaderRenderer");
  if (!head) return null;
  return {
    name: need(runsText(part(head, "accountName")), "the name of the account"),
    handle: runsText(part(head, "channelHandle")),
    picture: picture(part(head, "accountPhoto")),
  };
}
