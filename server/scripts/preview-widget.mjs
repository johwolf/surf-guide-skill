// Writes a standalone preview of the widget with fixture data (no MCP host):
// node scripts/preview-widget.mjs <out-dir> [fixture.json] [locale]
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [out = "preview", fixture = "biscay-canaries-3d.json", locale = "en"] = process.argv.slice(2);
const entry = `
import { report } from "./src/analysis";
import { render, setData, setLocale } from "./widget/main";
const c = ${readFileSync(join("..", "tests", "fixtures", fixture), "utf8")};
setLocale(${JSON.stringify(locale)});
setData(report(c.spots, c.marine, c.weather, c.hours, "2026-12-13T08:00Z"));
const root = document.getElementById("preview-root");
render(root);
document.getElementById("theme").onclick = () => {
  const d = document.documentElement;
  d.dataset.theme = d.dataset.theme === "dark" ? "light" : "dark";
};`;
const js = (await build({ stdin: { contents: entry, resolveDir: ".", loader: "ts" }, bundle: true, format: "esm", write: false })).outputFiles[0].text;
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "index.html"), `<!doctype html><html data-theme="light"><head><meta charset="utf-8">
<style>${readFileSync("widget/style.css", "utf8")}
body{max-width:720px;margin:16px auto;background:var(--bg)} #theme{margin:0 12px}</style></head>
<body><button id="theme">light/dark</button><div id="preview-root" style="padding:12px"></div>
<script type="module">${js}</script></body></html>`);
console.log(join(out, "index.html"));
