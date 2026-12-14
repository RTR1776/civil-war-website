// Run from the project root. Keep the public preview independent of Next.js,
// the network, and any credentials from a developer's environment.
import { buildSync } from "esbuild";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const asText = (file) => readFileSync(file, "utf8");
const asData = (file, mime) => "data:" + mime + ";base64," + readFileSync(file).toString("base64");
const root = "/civil-war-website";
const files = {};
const images = {};
for (const name of readdirSync("public/data/franklin").sort()) {
  if (!name.endsWith(".json")) continue;
  const path = "/data/franklin/" + name;
  files[root + path] = asText("public" + path);
}
files[root + "/field/franklin.glb"] = readFileSync("public/field/franklin.glb").toString("base64");
for (const name of ["tree-0", "tree-1", "tree-2", "stubble"]) {
  const path = "/field/" + name + ".webp";
  images[root + path] = asData("public" + path, "image/webp");
}

const result = buildSync({
  stdin: {
    contents: `
      import { createRoot } from "react-dom/client";
      import App from "./src/app/page";
      const files = ${JSON.stringify(files)};
      const images = ${JSON.stringify(images)};
      const fetchFile = window.fetch.bind(window);
      window.fetch = async (path, ...args) => {
        if (!Object.hasOwn(files, path)) return fetchFile(path, ...args);
        const data = path.endsWith(".json") ? files[path] :
          Uint8Array.from(atob(files[path]), c => c.charCodeAt(0));
        return new Response(data);
      };
      const proto = HTMLImageElement.prototype;
      const original = Object.getOwnPropertyDescriptor(proto, "src");
      Object.defineProperty(proto, "src", {
        ...original, set(v) { original.set.call(this, images[v] || v); }
      });
      createRoot(document.getElementById("root")).render(<App/>);
    `,
    loader: "tsx",
    resolveDir: process.cwd(),
    sourcefile: "standalone.tsx",
  },
  bundle: true, platform: "browser", format: "iife", write: false, minify: true, jsx: "automatic",
  alias: {
    "next/dynamic": "./scripts/preview/dynamic.jsx",
    "mapbox-gl": "./scripts/preview/mapbox.mjs",
  },
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_BASE_PATH": JSON.stringify(root),
    "process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN": '""',
  },
}).outputFiles[0].text;

const fonts = asText("scripts/preview/fonts/fonts.css").replace(
  /url\(\.\/([a-z0-9-]+\.woff2)\)/g,
  (_, file) => 'url(' + asData("scripts/preview/fonts/" + file, "font/woff2") + ')',
);
const normalize = "*{border:0 solid}button{margin:0;padding:0}body{line-height:1.5}button,input{font:inherit}h1,h2,h3,p,figure{margin:0}svg{display:block}";
const base = asText("src/app/globals.css").replace(/^@import .*$/gm, "");
const plate = (selector, file) => selector + '{background-image:url("' + asData(file, "image/webp") + '")!important}';
const stills = readdirSync("public/walkthrough").sort()
  .filter((name) => /^[a-z-]+\.webp$/.test(name))
  .map((name) => plate('.walk-still[data-still="' + name.slice(0, -5) + '"]', "public/walkthrough/" + name));
const css = [
  fonts, normalize, asText("src/app/walkthrough.css"), base,
  ".share-button{display:none!important}",
  plate(".house-plate", "public/field/carter.webp"),
  plate(".intro-plate", "public/field/franklin.webp"),
  ...stills,
].join("\n");
const audio = asData("public/walkthrough/franklin.mp3", "audio/mpeg");
const notices = asText("docs/THIRD_PARTY_NOTICES.txt");
if (notices.includes("-->")) throw new Error("Unexpected comment boundary in notices");

const html = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>The Battle of Franklin | Narrated walkthrough</title>
<meta name="description" content="Explore Franklin in 1864 or watch a five-chapter narrated history with captions and sources.">
<style>${css}</style></head>
<body><div id="root"></div>
<noscript>Enable JavaScript and open this file in a browser to watch the Franklin walkthrough.</noscript>
<script>${result.replaceAll("</script", "<\\/script")}</script>
<script type="application/octet-stream" id="franklin-recording">${audio}</script>
<!--
Project credits: https://github.com/RTR1776/civil-war-website/blob/franklin-preview/CREDITS.md
${notices}
--></body></html>
`;
mkdirSync("build", { recursive: true });
writeFileSync("build/index.html", html);
console.log("SHA-256", createHash("sha256").update(html).digest("hex"), "build/index.html");
