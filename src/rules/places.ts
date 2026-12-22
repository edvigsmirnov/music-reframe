/** What the middle of the interface can show. */
export type Place = { kind: "playlist"; id: string };

/** The place an address of YouTube Music leads to, or null for a page we have no list for. */
export function placeOf(address: string): Place | null {
  const { pathname, searchParams } = new URL(address);
  const id = pathname === "/playlist" ? searchParams.get("list") : pathname.match(/^\/browse\/VL([\w-]+)$/)?.[1];
  return id ? { kind: "playlist", id } : null;
}

/** YouTube Music's own address, so a reload, a bookmark and the normal page open the same place. */
export const addressOf = ({ id }: Place) => `/playlist?list=${encodeURIComponent(id)}`;

export const isSamePlace = (a: Place, b: Place) => a.kind === b.kind && a.id === b.id;
