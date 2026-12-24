// Builds the extension into dist/: one script for the page's world, one for ours. "--watch" builds again on a change.
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { type BuildOptions, build, context } from "esbuild";
import manifest from "../src/manifest.json" with { type: "json" };
import { bundling } from "./bundling.ts";

const root = join(import.meta.dirname, "..");
const out = join(root, "dist");

const icons = Object.values(manifest.icons).map((file) => ({
  in: join(root, "src", file),
  out: file.replace(".png", ""),
}));

const options: BuildOptions = {
  ...bundling,
  entryPoints: [
    { in: join(root, "src/link/link.ts"), out: "link" },
    { in: join(root, "src/main.tsx"), out: "main" },
    { in: join(root, "src/manifest.json"), out: "manifest" },
    ...icons,
  ],
  loader: { ...bundling.loader, ".json": "copy", ".png": "copy" },
  outdir: out,
  format: "iife",
  target: `chrome${manifest.minimum_chrome_version}`,
  logLevel: "info",
};

await rm(out, { recursive: true, force: true });
if (process.argv.includes("--watch")) await (await context(options)).watch();
else await build({ ...options, minify: true });
