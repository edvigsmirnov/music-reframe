import type { BuildOptions } from "esbuild";

/** How the sources are bundled, whatever the output is for. */
export const bundling: BuildOptions = {
  bundle: true,
  // The default writes each letter of other alphabets as six signs.
  charset: "utf8",
  loader: { ".css": "text" },
  jsx: "automatic",
  jsxImportSource: "preact",
  logLevel: "warning",
};
