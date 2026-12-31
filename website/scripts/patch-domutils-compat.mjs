#!/usr/bin/env node
/**
 * Restores the domutils@3 adapter surface on the installed domutils@4.
 *
 * Why this exists (cabinet #5731): the domutils security advisories are fixed
 * only in 4.1.0+, so website/package-lock.json must resolve domutils >= 4.1.x.
 * But css-select@5.2.2 and cheerio-select@2.1.0 — still the latest releases,
 * pinned by cheerio 1.2.x — build their default traversal adapters from the
 * domutils namespace and call adapter.isTag, isCDATA, isText, isComment,
 * isDocument and hasChildren. domutils@3 re-exported those guards from
 * domhandler; domutils@4 dropped the re-exports, so a forced bump dies with
 * "adapter.isTag is not a function" during "docusaurus build". No upstream
 * release pairs domutils@4 with a compatible cheerio yet (checked:
 * cheerio latest 1.2.0, cheerio-select latest 2.1.0, css-select 6.0.0 is
 * still domutils@3-based, css-select 7.0.0 dropped the _compileToken export
 * cheerio-select needs).
 *
 * What this does: appends the six guard re-exports to the installed
 * domutils@4 ESM entry point. The patched code paths genuinely run
 * domutils@4.1.2; only the trivial type guards come from domhandler (its
 * isTag is a node.type === "tag" check, and domelementtype@2/@3 share the
 * same constant strings, so it works on domhandler@5 nodes too).
 *
 * Removal: delete this script and the postinstall hook when cheerio ships a
 * domutils@4-compatible release, then drop the "domutils" override.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

const require = createRequire(import.meta.url);

// domutils@4 exports map does not expose ./package.json, so resolve the entry
// point and walk up to the package manifest beside it.
const entry = require.resolve("domutils");
let root = dirname(entry);
let manifest = join(root, "package.json");
for (let i = 0; i < 3 && !existsSync(manifest); i++) {
  root = dirname(root);
  manifest = join(root, "package.json");
}
if (!existsSync(manifest)) {
  throw new Error("[domutils-compat] cannot locate package.json from " + entry);
}

const pkg = JSON.parse(readFileSync(manifest, "utf8"));
const major = Number(String(pkg.version).split(".")[0]);

if (major !== 4) {
  console.log("[domutils-compat] domutils@" + pkg.version + " is not v4 - nothing to patch");
  process.exit(0);
}

const MARKER = "/* domutils-compat adapter surface - cabinet #5731 */";
const source = readFileSync(entry, "utf8");

if (source.includes(MARKER)) {
  console.log("[domutils-compat] already applied to domutils@" + pkg.version);
  process.exit(0);
}

const patch =
  "\n" + MARKER + "\n" +
  "// domutils@3 re-exported these node guards from domhandler; domutils@4\n" +
  "// dropped the re-exports, breaking the default adapters in css-select@5.x\n" +
  "// and cheerio-select@2.x (adapter.isTag is not a function).\n" +
  'export { isTag, isCDATA, isText, isComment, isDocument, hasChildren } from "domhandler";\n';

writeFileSync(entry, source + patch);
console.log("[domutils-compat] restored @3 adapter surface on domutils@" + pkg.version);
