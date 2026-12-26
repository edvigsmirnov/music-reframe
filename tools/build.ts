// Builds the extension into one folder per kind of browser: dist/ for Chrome, Edge and Opera, dist-firefox/ for Firefox.
// Each holds one script for the page's world and one for ours. "--watch" builds again on a change.
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { type BuildOptions, build, context, type Plugin } from "esbuild";
import manifest from "../src/manifest.json" with { type: "json" };
import { bundling } from "./bundling.ts";
import { firefoxManifest, MIN_FIREFOX } from "./firefox-manifest.ts";

const root = join(import.meta.dirname, "..");
const manifestFile = join(root, "src/manifest.json");

const icons = Object.values(manifest.icons).map((file) => ({
  in: join(root, "src", file),
  out: file.replace(".png", ""),
}));

const options: BuildOptions = {
  ...bundling,
  entryPoints: [
    { in: join(root, "src/link/link.ts"), out: "link" },
    { in: join(root, "src/main.tsx"), out: "main" },
    { in: manifestFile, out: "manifest" },
    ...icons,
  ],
  loader: { ...bundling.loader, ".json": "copy", ".png": "copy" },
  format: "iife",
  logLevel: "info",
};

const manifestForFirefox: Plugin = {
  name: "manifest for Firefox",
  setup({ onLoad }) {
    onLoad({ filter: /[\\/]src[\\/]manifest\.json$/ }, async ({ path }) => {
      const changed = firefoxManifest(JSON.parse(await readFile(path, "utf8")));
      return { contents: JSON.stringify(changed, null, 2), loader: "copy" };
    });
  },
};

const builds: BuildOptions[] = [
  { ...options, outdir: join(root, "dist"), target: `chrome${manifest.minimum_chrome_version}` },
  {
    ...options,
    outdir: join(root, "dist-firefox"),
    target: `firefox${MIN_FIREFOX}`,
    plugins: [manifestForFirefox],
  },
];

const isWatching = process.argv.includes("--watch");
for (const each of builds) {
  await rm(each.outdir as string, { recursive: true, force: true });
  if (isWatching) await (await context(each)).watch();
  else await build({ ...each, minify: true });
}
