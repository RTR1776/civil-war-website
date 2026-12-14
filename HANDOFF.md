# Franklin battlefield handoff

## Narrated walkthrough

The live source branch is [work/franklin-blender-field](https://github.com/RTR1776/civil-war-website/tree/work/franklin-blender-field).
The [public preview file](https://github.com/RTR1776/civil-war-website/blob/franklin-preview/index.html)
is a single HTML document. Choose **Download raw file**, save as `index.html`
and open in a browser. Use **Watch the walkthrough** for the film.
The preview carries its media and fonts. The third-party HTML viewer could not be
verified here. Use GitHub for file distribution.

[Script and evidence](docs/walkthrough.md) · [Art, voice and license credits](CREDITS.md) ·
[Third-party notices](docs/THIRD_PARTY_NOTICES.txt)

- Source before this round was [8b20309](https://github.com/RTR1776/civil-war-website/commit/8b20309b98182a5e8a3a36121553eacd52513133).
  The previous standalone build remains in [e9dfc9a](https://github.com/RTR1776/civil-war-website/blob/e9dfc9a696a9bf8670dc073b2efd1213e7a46c68/index.html).
- `work/franklin-blender-field` holds the reviewed source. `franklin-preview`
  carries a copy plus the generated root `index.html`. Updating source alone
  does not rebuild the snapshot. Keep generated HTML out of the source branch.
- The publication scope excludes `main` and `gh-pages`. A push to `main`
  triggers the Pages workflow. No changes to that workflow or sharing permissions
  are part of this round.

## Publication record

The standalone file was built from [source a0af76e](https://github.com/RTR1776/civil-war-website/commit/a0af76ee135a7fc7c9e54c0a15e70fb562f696b3)
and published in [preview cdcaaed](https://github.com/RTR1776/civil-war-website/commit/cdcaaed23ce1154c75ee8e62dc9802c80eac35d1).
The preview commit keeps the previous preview as its first parent and the source
release as its second. A subsequent documentation-only update on the source
branch records these IDs. To reproduce the published version exactly, use
`git archive a0af76ee135a7fc7c9e54c0a15e70fb562f696b3` in the preparation below.

GitHub reported public visibility. All 133 source files and all 134 preview
files matched the release trees, including modes and object IDs. The full
[review file](https://github.com/RTR1776/civil-war-website/blob/cdcaaed23ce1154c75ee8e62dc9802c80eac35d1/index.html)
was read back in 11 ranges and matched the generated HTML byte for byte.
The [preview credits](https://github.com/RTR1776/civil-war-website/blob/franklin-preview/CREDITS.md)
and [notices](https://github.com/RTR1776/civil-war-website/blob/franklin-preview/docs/THIRD_PARTY_NOTICES.txt)
were checked through GitHub. The production heads remained `main@e81f992`
and `gh-pages@46ceeea`.

The visitor browser helper failed to start with OS error 2, including after a
reset. The shell could not resolve raw.githack.com and the web reader could
not retrieve the branch or commit URL. Anonymous browser access and playback
through that service remain unconfirmed. Share the GitHub file and download
instructions until a live browser verifies the hosted path.

## Player and rendering

- `src/features/battlefield/walkthrough/tour.json` contains the 41 timed captions.
  Each chapter begins on its first cue. In `story.ts`, cuts reference that cue
  list by index, so retime both when re-recording. The 145.785-second mono MP3
  and eleven WebP stills are under `public/walkthrough`.
- `player.ts` constructs media inside the visitor's gesture. Its external store
  drives the React controls. The 3D render loop reads the same playhead directly.
  Pausing, hiding the page or opening the transcript stops playback. Exit releases
  the recording. The standalone edition embeds the MP3 as inert text until selection.
- `BattlefieldExperience` keeps the previous view mounted and inert while the
  walkthrough is open. The map loop suspends and `Battlefield3D` uses a second
  camera in the same renderer. The existing orbit target, playback flag, clock,
  speed, panel state and formation selection stay in place. Effects and field
  sound are suppressed. No tour state is written to the permalink.
- The standalone review file bundles the actual React app with local assets,
  fonts and scenario data, a lazy loader in place of Next dynamic imports, and
  no satellite or link-sharing integration.

## Reproducing the standalone checks

Run from the source branch root. The release used Node 25.3.0, npm 11.7.0,
esbuild 0.28.2, React and React DOM 19.2.4, scheduler 0.27.0, Three.js 0.185.1,
Zustand 5.0.14 and Vitest 3.2.4. The available packages differ from the Next.js
lockfile. To reproduce the preview separately, use an empty temporary directory
and a trusted checkout. The following preparation leaves the checkout untouched.

```bash
set -e
review=$(mktemp -d)
git archive HEAD | tar -x -C "$review"
cd "$review"
mkdir -p build/deps
printf '{}\n' > build/deps/package.json
npm install --prefix build/deps --no-audit --no-fund --package-lock=false --save-exact \
  react@19.2.4 react-dom@19.2.4 scheduler@0.27.0 zustand@5.0.14 \
  three@0.185.1 esbuild@0.28.2 vitest@3.2.4 typescript@5.9.3 \
  @types/node@22.19.15 @types/react@19.2.15
ln -s build/deps/node_modules node_modules
curl -fsSL https://raw.githubusercontent.com/WebReflection/linkedom/6e2ae0ca56adc00f9e6e7d35971f22d676a454ff/worker.js -o build/worker.mjs
```

The offline run used previously available copies of the same runtime and LinkeDOM
worker. `check.mjs` verifies the worker's Git blob ID before loading it. The worker
is test-only and is excluded from the HTML and source history. Run these checks
in that prepared directory or an equivalent working tree.

```bash
set -e
npm run scenario:validate
node node_modules/vitest/vitest.mjs run --config scripts/preview/vitest.config.mjs
node node_modules/typescript/bin/tsc --strict --noEmit --skipLibCheck --resolveJsonModule \
  --jsx react-jsx --esModuleInterop --target ES2019 --module ESNext --moduleResolution bundler \
  --types node,react,vitest/globals src/features/battlefield/walkthrough/{Walkthrough.tsx,player.ts,story.ts,player.test.ts}
node scripts/preview/build.mjs
git hash-object build/index.html
node scripts/preview/check.mjs normal 1350
node scripts/preview/check.mjs normal 320
for mode in normal blocked pending error missing; do
  node scripts/preview/check.mjs "$mode" 390
done
ffprobe -v error -show_entries format=duration -of default=nw=1 public/walkthrough/franklin.mp3
ffmpeg -v error -i public/walkthrough/franklin.mp3 -f null -
lame --silent --decode public/walkthrough/franklin.mp3 build/independent.wav
```

Release HTML SHA-256 is `793cc67035ee975e04dd4ec662a4714af91ecd9b7bc3c281f8bb3b710f6e2ee6`.
The Git blob is `a630ab98bfbe4beab52c695ed7964da1efa7e66e` (11,986,396 bytes).
The MP3 SHA-256 is `3b96369cbf5ba278a0f63636d2fa810ec611cf8ddfdc7a1305502d2340dfc18a`.
A changed bundler or runtime can change the HTML hash.

### What was verified

- Scenario validation, the focused TypeScript check and 74 tests in 11 Node suites passed. The standalone
  DOM test uses a simulated audio clock. It checked opt-in, all 41 caption cues,
  five chapters, 11 fallback images, 34-second seek, pause/resume, CC, mute,
  seven distinct transcript links, keyboard controls, end, replay, exit, prior
  story time and voice selection. It also tested late metadata, blocked playback,
  missing audio and decode failure. Widths are simulated inputs, not layout tests.
- The narration was reviewed by ear. FFmpeg and LAME independently decoded
  3,498,840 mono samples at 24 kHz. The accent has no independent regional
  verification. The Tennessee archaeology evidence used indexed excerpts.
- An offscreen Three.js test rendered the release HTML at
  1080 × 660 and 390 × 844 with reduced motion on the portrait run. The desktop
  view returned to Carter House at 4 PM after the river and ranks. Simulated GL
  loss exposed matching stills. That test used a local graphics adapter. The
  reproducible DOM test above only checks fallback behavior.
- The browser helper could not start. Real browser audio, CSS, physical touch,
  and mobile graphics performance remain unconfirmed. The full Next.js build
  and browser suite require the missing locked dependencies. The preview
  omits the optional satellite layer and clipboard button.

## Testing the full website

Use a separate clean checkout with Node 22 and package access. The browser
regression file is [e2e/walkthrough.spec.ts](e2e/walkthrough.spec.ts).

```bash
npm ci
npm run scenario:validate
npm test
npm run lint
npx playwright install chromium
npm run test:e2e -- e2e/walkthrough.spec.ts
npm run test:e2e
NEXT_OUTPUT=export NEXT_PUBLIC_BASE_PATH=/civil-war-website npm run build
```

In a real desktop and phone browser, verify initial silence, audible narration,
captions at each chapter, muted playback, seek, pause, replay, transcript links
and Escape. Start a second time from a manually orbited Carter House, exit,
and compare the orbit, clock, history panel and sound setting. Repeat with
reduced motion and with WebGL disabled. Check the exported URLs under
`/civil-war-website/` before considering a separate production release.

## Where to continue

- **Opening and navigation.** `IntroOverlay.tsx` offers the ranks and the
  Carter House at 4 PM alongside the map and guided story. `Battlefield3D.tsx`
  manages tracking, orbit controls, selection, the house note and the still
  fallback. Camera presets and portrait framing live in `three/viewpoints.ts`.
- **Blender assets.** `scripts/blender/franklin.py` produces the ten models
  in `public/field/franklin.glb`, the cover, house still, tree portraits and
  grass patch. The GLB is 1,905,100 bytes against a 2 MiB test limit.
  Use the `studio` task to regenerate editable figure groups. Keep mesh names
  and the numeric `_PART` IDs aligned with `fieldAssets.ts` and `figureMaterial.ts`.
- **Rendering.** `armies3d.ts` advances gait from the scenario clock, switches
  to silhouettes beyond 78 metres and preserves picking. `landscape.ts` and
  `scene3d.ts` place the yard, ground detail, stubble and roadside trees.
  `sky3d.ts` controls the sky and sun. Individual clothing, poses, dust and
  vegetation are illustrative. Keep the distinction from documented history.
