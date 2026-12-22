import type { Song } from "../youtube/types.ts";

const plain = (text: string) => text.trim().toLowerCase();

/** Whether the text holds the typed words as they stand, whatever their case. Nothing typed matches everything. */
export const matches = (typed: string, text: string) => plain(text).includes(plain(typed));

export const songText = ({ title, artists, album }: Song) =>
  [title, ...artists.map(({ name }) => name), album?.name ?? ""].join(" ");
