import type { BuildOptions } from "esbuild";

/** How the sources are bundled, whatever the output is for. */
export const bundling: BuildOptions = {
  bundle: true,
  loader: { ".css": "text" },
  jsx: "automatic",
  jsxImportSource: "preact",
  logLevel: "warning",
};
