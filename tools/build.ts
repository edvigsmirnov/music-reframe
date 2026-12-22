// Builds the extension into dist/: one script for the page's world, one for ours. "--watch" builds again on a change.
import { copyFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { type BuildOptions, build, context } from "esbuild";
import { bundling } from "./bundling.ts";

const root = join(import.meta.dirname, "..");
const out = join(root, "dist");

const options: BuildOptions = {
  ...bundling,
  entryPoints: { link: join(root, "src/link/link.ts"), main: join(root, "src/main.tsx") },
  outdir: out,
  format: "iife",
  target: "chrome120",
  logLevel: "info",
};

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await copyFile(join(root, "src/manifest.json"), join(out, "manifest.json"));
if (process.argv.includes("--watch")) await (await context(options)).watch();
else await build({ ...options, minify: true });
