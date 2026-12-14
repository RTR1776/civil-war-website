# The Battle of Franklin · November 30, 1864

[**Download the narrated walkthrough from GitHub**](https://github.com/RTR1776/civil-war-website/blob/franklin-preview/index.html) · [Audio & art credits](CREDITS.md) · [Developer handoff](HANDOFF.md)

Choose **Download raw file** and open `index.html` in a browser. This standalone
preview includes the interactive map, the field, narration and transcript.
Choose **Watch the walkthrough** to start listening. No account, token or build
step is required to run the downloaded file.

[![An autumn road into Franklin at dusk, rendered in Blender](public/field/franklin.webp)](https://github.com/RTR1776/civil-war-website/blob/franklin-preview/index.html)

Follow the battle from Winstead Hill to the Carter House and into the night.
The guided story, hand-drawn map and 3D field share a clock. Pause at a turning
point to inspect a formation or read a first-person account with its source.

## Watch the walkthrough

Choose **Watch the walkthrough** on the title screen or **Walkthrough** in the view bar.
The 2-minute, 26-second film starts only when selected. The five chapters follow the
road from Spring Hill to Franklin, the Harpeth, the Carter household, Carnton as a
hospital and the campaign's aftermath. Use the numbered chapters or seek bar.
**CC** controls captions. Muting turns captions on. **Transcript & sources** pauses
the film and opens a reading copy with links for each chapter.

**Exit to Explore** or Escape returns to your prior view, time and selection.
Opening from the title leads back to Explore. Escape closes the transcript first.
When focus is on the player, Space toggles playback and the arrow keys change
chapters. Native controls retain their keyboard behavior.

The walkthrough uses the existing field, a separate camera and fixed moments.
Reduced motion holds each view steady. If WebGL is unavailable the same views
appear as stills. If sound cannot load the captions keep time. The self-contained
download carries the recording for offline use. The normal site requests it only
when the walkthrough opens.

[Read the script, evidence and production notes](docs/walkthrough.md).

## A first visit

1. Choose **Enter the 3D field** to join Cleburne’s infantry at 4 PM. Select
   **Cavalry** to follow Wilson’s column, or **Cleburne’s division** to see
   the line in relation to the road.
2. Choose **Carter House** to see the east front. Open **Inside the Carter House**
   for the historical note and links to the evidence for its reconstruction.
3. Drag to orbit, zoom to change distance and click a formation to inspect it.
   Select a viewpoint again to resume following. Press **Space** to play or pause.

The standalone preview runs offline. Source links open external websites
when selected. Satellite imagery and the copy-link button are available in
a configured web build. See [the build, tests and verification limits](HANDOFF.md)
for preview details.

## Run

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Optional: set `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` to enable the extra
**Satellite** view (a modern-day Mapbox comparison). Without it the site is
fully functional on the built-in engine.

## The experience

- **Opening scene** — a Blender Cycles rendering of the road into Franklin.
  Enter the 3D field at 4 PM, visit the Carter House, watch the narrated
  walkthrough, play the guided story or explore the map. The house opens on its east front at the same moment
  as the infantry view. The historical note includes the survey and sources.
  Without WebGL the site shows a labeled still with access to the map.
- **Story mode** — guided playback through five chapters on authored camera
  rails; narrative beats surface as lower-third captions as the clock crosses
  them; each chapter plays for a consistent screen time regardless of its
  historical span.
- **The living map** — parchment terrain with hachured hills, the Harpeth
  River, pikes, the Nashville & Decatur railroad, the Federal earthworks
  (sawtooth entrenchment symbology), and the town grid of Franklin. Division
  blocks move along their documented tracks, shrink with attrition, trade
  musket-flash and powder-smoke particle fire when engaged — and the whole
  field passes through golden hour, dusk, and a moonless night in which the
  fighting is lit by muzzle flashes.
- **Explore mode** — free pan/zoom/pinch, hover tooltips, click a division for
  a live intel card (strength, losses so far, order, engagement, confidence),
  and optionally lock the camera to follow it.
- **Voices of Franklin** — eighteen verbatim first-person accounts from both
  sides, pinned to the minute and the ground. Each surfaces beside the map as
  the clock reaches it, with a pulsing mark at the speaker's position, and
  carries its citation. Nothing is paraphrased and nothing is invented; the
  panel lists them all, filterable by side, with jump-to-moment. Two more
  accounts of the morning after close the epilogue.
- **The sound of the field** — synthesized live in the browser, off until you
  ask for it. Wind that thins and rises in pitch after dark; a musketry roll
  with individual cracks fired at a Poisson rate set by the same casualty
  curve that drives the muzzle flashes; guns with a long tail through a
  feedback-delay network standing in for the roll back off the Harpeth hills.
  The optional narrated walkthrough has a separate recorded soundtrack.
- **3D Field** — a fully three-dimensional battlefield built with three.js on
  the same simulation clock: procedural terrain raised from the map data
  (Winstead Hill, the Harpeth valley, Figuers Bluff), the earthworks and Fort
  Granger in relief, the town, and the armies as thousands of instanced
  figures in ranks — infantry, Forrest's and Wilson's cavalry on the flanks,
  and artillery at the batteries. Overhead, a sky dome on the same clock:
  the sun's disk and scatter, wind-sheared cirrus, the twilight wedge and Belt
  of Venus opposite the sun as it sets, and after dark a full star field and
  the Milky Way with no moon — on November 30, 1864 the moon was two days past
  new. Muzzle flashes and powder smoke ripple along the engaged fronts
  (blooming after dark), the fallen accumulate where the lines stood, and
  casualties thin the ranks in real time. Orbit freely or
  jump between seven vantage points, including a street-level look at the Carter House,
  a cavalry escort and a view from within the infantry ranks. Click a line to inspect it.
- **Control dock** — scrubbable timeline with chapter segments and event pips,
  play/pause and 1×/2×/4× speeds, a battlefield clock with day-phase badge
  (rendered in the battle's own UTC−6 time, not the visitor's timezone), and a
  climbing casualty counter.
- **Records** — every claim on the map is tagged *documented* or *inferred*;
  the records panel lists claims, sources, and data-integrity checks, with
  "trace on timeline" jumps.
- **Epilogue** — documented casualty totals, the six fallen generals, and the
  aftermath.
- **Share a moment** — the address bar tracks what is on screen (the battle
  clock, the view, any selected formation or account, whether the sound is
  on), and the link button copies it. Opening such a link lands on that
  moment, paused, past the title card:
  `/#t=1705&view=3d&unit=conf-cleburne-division`.

Keyboard: `Space` play/pause · `←`/`→` step 15 minutes · `Esc` close panels.
Honors `prefers-reduced-motion` (no particles, instant camera).

## Rebuilding the Blender assets

The checked-in models and images run without Blender. To regenerate them from
the repository root with Blender 5.3, run each build in a fresh process.

```bash
for task in models stubble trees cover yard; do
  blender -b --factory-startup -t 6 --python-exit-code 1 -P scripts/blender/franklin.py -- "$task"
done
```

Use `cover --save-only` to write `Franklin.blend` in the working directory
with both the opening composition and a separate Carter House and field
models scene. Use `cover --save` to render as well, or `cover --draft` for a
quick proof. With `yard --save`, Blender writes `Carter-House.blend` and
renders `public/field/carter.webp`. Use `yard --save-only` for the two editable
scenes without rendering. The model studio in each file contains all ten web
meshes. The title and fallback use the stills. The 3D view draws the house,
yard trees and wall from the GLB with lighting tied to the timeline.

Run the same command with `studio` to save `Franklin-Ranks.blend` in the
working directory. The first scene contains the four figures with named
vertex groups. The second holds the full set of ten models. The `stubble`
task renders the original transparent grass patch used around the camera.

Opening the field loads `public/field/franklin.glb`, three tree portraits
and `stubble.webp`. The four near figures use metre-scale geometry, vertex
colour and a custom `_PART` attribute. Blender writes the part IDs and
`figureMaterial.ts` uses them for the movement and shadow passes. Keep
these IDs in sync when editing the meshes. A cached older mesh displays
a static pose. If the grass texture is missing the field draws simple blades.

At 78 metres the renderer switches to coloured silhouettes. The figure count,
unit selection and mapped positions remain independent of the camera.
Close cameras turn with the tracked formation. On the accelerated timeline,
the walk cycle uses a readable cadence and stops on stationary intervals.
Reduced motion disables the stride and trailing dust. The distribution of
clothing, packs, horse colours, individual files, roadside trees and grass
is illustrative. The scenario supplies the formations and their movements.

The Carter House has a dedicated mesh at the scenario landmark. Its 54-foot
brick elevation, stepped parapets, double doors, fanlight and window layout
follow the [National Historic Landmark description, section 7](https://npgallery.nps.gov/pdfhost/docs/NRHP/Text/66000734.pdf)
and the [National Park Service study](https://npshistory.com/publications/srs/bafr-srs.pdf).
The small front porch was a postwar addition. The model includes a rear gallery,
frame wing, kitchen, smokehouse and farm office.

The [Tennessee Division of Archaeology report, pp. 26–35](https://www.tn.gov/content/dam/tn/environment/archaeology/documents/reportofinvestigations/arch_roi14_carter_house_2010.pdf#page=37)
describes the earlier cedar roof, side windows added around 1940, the well
and later paving of the front path. Compare the [HABS survey](https://www.loc.gov/item/tn0164/).
The unpaved approach, fieldstone wall, tree positions, ambient light at the
door and orchard arrangement are interpretations. The surveys and reports
serve as references only. All geometry and renderings were created for the site.

The
[Battle of Franklin Trust](https://boft.org/carter-house-history) records how
the house was occupied on November 30. The outbuilding placements, materials,
surrounding vegetation, clothing and individual poses are illustrative.
The map and the field use the same scenario tracks and clock.

## Architecture

```
src/
  app/                      Next.js shell + global design system
  features/battlefield/
    BattlefieldExperience   Top-level stage: overlays, HUD, keyboard control
    CanvasBattlefield       Canvas host: RAF loop, camera direction, input
    engine/
      scene.ts              The painter: terrain, layers, troops, lighting
      camera.ts             Eased camera with world<->screen transforms
      direction.ts          Chapter rails, beat poses, attract shots
      particles.ts          Musket flash + smoke systems
      projection.ts         Local meters projection + Mapbox-zoom mapping
    three/
      Battlefield3D         3D host: renderer, orbit controls, raycast select
      scene3d.ts            Terrain, works, buildings, trees, fort, lighting
      fieldAssets.ts        Blender mesh and texture loading, ownership and disposal
      landscape.ts          Ground detail and camera-local grass
      sky3d.ts              Sky dome shader: sun, cirrus, twilight, stars
      armies3d.ts           Instanced infantry/cavalry/artillery + the fallen
      figureMaterial.ts     Shared poses, colour variation, shadows and dust
      effects3d.ts          Muzzle flash & smoke pools
      heightfield.ts        Procedural elevation from hills/river data
      troopLayout.ts        Rank/file formation layout math
      viewpoints.ts         Cinematic vantage presets
    ControlDock / StoryRail / IntelCard / RecordsPanel /
    VoiceCard / VoicesPanel / IntroOverlay / EpilogueOverlay
    useBattlefieldAudio     Runs the synth alongside the simulation
    usePermalink            Keeps the address bar on the current moment
    PresentDayMapbox        Optional satellite comparison (token-gated)
  lib/audio/
    battlefieldAudio.ts     Procedural wind, musketry, and guns (no assets)
  lib/battle/
    store.ts                Zustand simulation/story state (chapter-paced playback)
    interpolation.ts        Position + casualty interpolation
    intensity.ts            Volume of fire, from the casualty-rate curve
    time.ts                 Battle clock (fixed UTC−6), day phases, light curve
    permalink.ts            Encode/decode the shareable moment
    scenarioLoader.ts       Data loading + legacy adaptation
    validation.ts           Evidence-linkage validation
```

The render loop reads the store transiently (no React re-render per frame);
UI components subscribe to coarse time slices only.

## Data

Franklin content lives in `public/data/franklin`:
`manifest.json`, `divisions.json`, `events.json`, `chapters.json`,
`mapLayers.json`, `evidence.json`, `voices.json`, `sources.json`.

Every entry in `voices.json` is a direct quotation with a `sourceId` into
`sources.json`. Validation rejects an account with an empty quote, an unknown
source, or a time outside the battle window — both in the app and in
`npm run scenario:validate`.

Schema docs are in `docs/schemas/`. Chapter camera rails use sim-time
`timeOffsetMs` from the chapter start. Map-layer features accept an optional
`radiusM` on `hill` points for the hachure renderer. Geometry is approximate
and stylized; every feature carries evidence references.

```bash
npm run scenario:validate   # referential-integrity checks
npm run scenario:pack       # regenerate render-pack.json
```

## Testing

```bash
npm run scenario:validate
npm test          # vitest unit suite (engine math, store, time, shell)
npm run test:e2e  # Playwright: intro, story, scrub, records, epilogue, mobile
```

In environments with a preinstalled Chromium, point Playwright at it:
`PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium npm run test:e2e`.

## Historical note

Times display in the battle's local mean time (fixed UTC−6). Sunset on
November 30, 1864 at Franklin came at roughly 4:33 PM. The moon was 1.9 days
past new — about four percent lit, and down soon after the sun — so most of
the battle really was fought in darkness, and the 3D night sky carries stars
but no moon. On-map positions and
the live casualty curve interpolate between documented fixes and are tagged
accordingly; documented totals appear in the epilogue with citations.
