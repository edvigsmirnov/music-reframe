/** The browser reads the file from the page's memory while it saves it, which can take a moment. */
const KEPT_MS = 60_000;

/** Puts a table into the user's downloads; the browser replaces the signs a file name cannot have. */
export function saveFile(name: string, table: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([table], { type: "text/csv" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), KEPT_MS);
}
