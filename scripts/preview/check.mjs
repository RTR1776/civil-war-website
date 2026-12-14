// Non-browser smoke test for the locally built artifact. The media clock and
// unavailable WebGL context are intentional. See e2e for actual browser tests.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

const read = (file) => readFileSync(file, "utf8");
const worker = readFileSync("build/worker.mjs");
const digest = createHash("sha1").update("blob " + worker.length + "\0").update(worker).digest("hex");
assert.equal(digest, "fa7dc792b82e558ed5265cbe5b175e7a859264cf", "Use the LinkeDOM revision in HANDOFF.md");
const { parseHTML } = await import("../../build/worker.mjs");
const html = read("build/index.html");
const { window } = parseHTML(html);
const { document, HTMLInputElement, HTMLImageElement, Event } = window;
const mode = process.argv[2] ?? "normal";
assert(["normal", "blocked", "pending", "error", "missing"].includes(mode));
const width = Number(process.argv[3] ?? 1350);
globalThis.window = window;
for (const key of ["document", "HTMLElement", "HTMLButtonElement", "HTMLCanvasElement",
  "HTMLImageElement", "HTMLInputElement", "Element", "Node", "Event", "CustomEvent"]) {
  globalThis[key] = window[key];
}
Object.assign(window, {
  innerWidth: width, innerHeight: width < 600 ? 844 : 860, devicePixelRatio: 1,
  location: { hash: "", pathname: "/index.html", origin: "file://", search: "", href: "file:///index.html", protocol: "file:" },
  history: { replaceState() {} },
  matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
});
globalThis.getComputedStyle = () => ({ getPropertyValue: () => "Georgia" });
window.requestAnimationFrame = globalThis.requestAnimationFrame = () => 1;
window.cancelAnimationFrame = globalThis.cancelAnimationFrame = () => {};
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
const proto = HTMLImageElement.prototype;
const src = Object.getOwnPropertyDescriptor(proto, "src");
Object.defineProperty(proto, "src", { ...src, set(value) {
  src.set.call(this, value);
  if (value.startsWith("data:image/webp;")) setTimeout(() => this.dispatchEvent(new Event("load")), 3);
} });

const instances = [];
let requests = 0;
class Media {
  paused = true;
  ended = false;
  readyState = mode === "pending" ? 0 : 4;
  currentTime = 0;
  attempts = 0;
  constructor() { instances.push(this); }
  set src(uri) {
    assert(uri.startsWith("data:audio/mpeg;base64,"));
    const bytes = Buffer.from(uri.split(",")[1], "base64");
    assert(bytes.equals(readFileSync("public/walkthrough/franklin.mp3")));
    requests++;
  }
  async play() {
    if (mode === "error") throw new DOMException("codec", "NotSupportedError");
    if (mode === "blocked" && !this.attempts++) throw new DOMException("permission", "NotAllowedError");
    this.paused = this.ended = false;
  }
  pause() { this.paused = true; this.onpause?.(); }
  at(time) { this.currentTime = time; this.ontimeupdate?.(); }
  removeAttribute(name) { assert.equal(name, "src"); this.removed = true; }
  load() { this.cleaned = true; }
}
if (mode !== "missing") window.Audio = globalThis.Audio = Media;

// Only run this test in a trusted checkout, immediately after building.
runInThisContext(document.querySelector("script").textContent, { filename: "standalone.js" });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const id = (name) => document.querySelector('[data-testid="' + name + '"]');
async function find(name) {
  for (let i = 0; i < 120 && !id(name); i++) await wait(30);
  assert(id(name), "Missing " + name);
  return id(name);
}
async function click(name) { (await find(name)).click(); await wait(40); }
async function key(key) {
  const event = new Event("keydown", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "key", { value: key });
  id("walkthrough").dispatchEvent(event);
  await wait(40);
}
const title = () => id("walk-title").textContent;
const caption = () => id("walk-caption")?.textContent;
const { chapters } = JSON.parse(read("src/features/battlefield/walkthrough/tour.json"));
await find("intro-overlay");
for (const name of ["field", "begin", "explore", "house", "walkthrough"]) assert(id("intro-" + name));
assert.equal(instances.length, 0);
assert.equal(requests, 0);
await click("intro-walkthrough");
await find("webgl-fallback");
assert(id("battlefield-app").hasAttribute("inert"));
assert.equal(title(), chapters[0].title);
assert.equal(id("walkthrough").getAttribute("data-renderer"), "still");
if (mode === "error" || mode === "missing") {
  assert(id("walk-cc").hasAttribute("disabled"));
  assert.match(document.querySelector(".walk-notice").textContent, /timed captions/);
  await click("walk-chapter-2");
  assert.match(caption(), /working farm/);
  await click("walk-play");
  assert.equal(id("walk-play").textContent, "Resume");
  await click("walk-exit");
  console.log("Passed caption-only playback", mode, width);
  process.exit(0);
}
assert.equal(instances.length, 1);
assert.equal(requests, 1);
const audio = instances[0];
if (mode === "blocked") {
  assert.equal(id("walk-play").textContent, "Play");
  await click("walk-play");
}
if (mode === "pending") {
  await click("walk-chapter-3");
  audio.readyState = 4;
  audio.onloadedmetadata();
  assert.equal(audio.currentTime, chapters[3].cues[0].at);
  await click("walk-chapter-0");
}
assert(!audio.paused);
const stills = new Set();
let count = 0;
for (const chapter of chapters) {
  for (const cue of chapter.cues) {
    audio.at(cue.at + .01);
    await wait(20);
    assert.equal(title(), chapter.title);
    assert.equal(caption(), cue.text);
    const name = document.querySelector(".walk-still").getAttribute("data-still");
    if (!stills.has(name)) {
      assert(html.includes(readFileSync("public/walkthrough/" + name + ".webp").toString("base64")));
      stills.add(name);
    }
    count++;
  }
}
assert.equal(count, 41);
assert.equal(stills.size, 11);
await click("walk-cc");
assert(!caption());
await click("walk-mute");
assert(audio.muted && !audio.paused && caption());
await click("walk-mute");
assert(!audio.muted);
await click("walk-play");
for (const n of [4, 1, 0, 2, 3]) {
  await click("walk-chapter-" + n);
  assert(audio.paused);
  assert.equal(audio.currentTime, chapters[n].cues[0].at);
  assert.equal(title(), chapters[n].title);
}
await key("ArrowRight");
assert.equal(title(), chapters[4].title);
await key("ArrowLeft");
assert.equal(title(), chapters[3].title);
await key(" ");
assert(!audio.paused);
await key(" ");
assert(audio.paused);
const slider = id("walk-seek");
Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(slider, "34");
slider.dispatchEvent(new Event("input", { bubbles: true }));
await wait(40);
assert.equal(audio.currentTime, 34);
await click("walk-play");
audio.at(94.4);
await wait(40);
assert.match(caption(), /McGavock/);
await click("walk-transcript");
assert(audio.paused);
assert.equal(id("walk-notes").querySelectorAll("article").length, 5);
const links = Array.from(id("walk-notes").querySelectorAll("a"), (a) => a.getAttribute("href"));
assert.equal(new Set(links).size, 7);
assert(links.some((link) => link.endsWith("/CREDITS.md")));
await key("Escape");
assert(!id("walk-notes"));
await click("walk-transcript");
await click("walk-jump-2");
assert.equal(title(), chapters[2].title);
await click("walk-play");
audio.ended = audio.paused = true;
audio.onended();
await wait(40);
assert.equal(id("walk-play").textContent, "Replay");
await click("walk-play");
assert.equal(audio.currentTime, 0);
assert(!audio.paused);
await key("Escape");
await find("battlefield-canvas");
assert(!id("walkthrough") && !id("battlefield-app").hasAttribute("inert"));
assert(id("mode-explore").className.includes("active"));

const clock = () => id("dock-clock-time").textContent;
const action = () => id("play-pause-button").getAttribute("aria-label");
await click("mode-story");
await click("chapter-chapter-nightfall");
assert.equal(clock(), "7:00 PM");
const before = action();
await click("mode-walkthrough");
await click("walk-chapter-3");
await click("walk-exit");
assert.equal(clock(), "7:00 PM");
assert.equal(action(), before);
assert(id("mode-story").className.includes("active"));
await click("mode-explore");
await click("mode-voices");
await click("voice-voice-govan-cleburne");
const card = (await find("voice-card")).textContent;
const prior = clock();
await click("mode-walkthrough");
await click("walk-chapter-4");
await click("walk-exit");
assert.equal(clock(), prior);
assert.equal(id("voice-card").textContent, card);
assert(instances.every((a) => a.paused && a.cleaned && a.removed));
console.log("Passed", mode, width, "five chapters, 41 cues, 11 stills, playback, credits, exit, restoration.");
process.exit(0);
