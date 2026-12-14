# Franklin battlefield handoff

## Review this milestone

[Open the field preview](https://raw.githack.com/RTR1776/civil-war-website/franklin-preview/index.html) or [jump to 4 PM](https://raw.githack.com/RTR1776/civil-war-website/franklin-preview/index.html#t=1600&view=3d).
The [README](README.md) has the visitor walkthrough, historical references,
architecture and Blender build commands.

| Branch | Purpose |
| --- | --- |
| `work/franklin-blender-field` | Review and merge the source, tests, documentation and original assets here. |
| `franklin-preview` | Share the self-contained `index.html` snapshot. Keep this generated file out of the source merge. |
| `main` | A push runs the [GitHub Pages workflow](.github/workflows/deploy-pages.yml) and publishes to `gh-pages`. |

The source is based on `e81f992`. The scenario data, movement tracks,
evidence links, voices, audio engine and simulation store have no changes
in this milestone. The new 3D work uses the same clock and formation IDs.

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

## Verification at handoff

| Check | Result |
| --- | --- |
| Scenario validation | Passed. |
| Offline unit suite | 68 passed in nine non-DOM suites, including model loading, selection, camera tracking and replaying a pose after seeking. |
| Scene checks | Seven views at noon, 4 PM, 4:30 PM, 5:15 PM, 7 PM and 9 PM. All 42 combinations preserved figure counts across camera changes. Both close views kept their assigned unit in frame. |
| Offscreen graphics | Rendered infantry, cavalry, division and Carter House at 1152 × 648. Rendered infantry and cavalry at 390 × 844. Used Three.js with a native software renderer. |
| Control checks | Exercised the four opening choices, playback and pause, map return, voice selection, records, chapter change and the WebGL fallback in a simulated DOM. |

The preview is an offline React bundle using cached dependencies, embedded
assets and fonts. It substitutes React lazy loading for Next.js dynamic loading
and omits the optional satellite layer and clipboard button. Download it from
[GitHub](https://github.com/RTR1776/civil-war-website/blob/franklin-preview/index.html)
if the HTML preview service is unavailable. A later source push does not
automatically rebuild this snapshot.

## Before a production release

The local environment lacked the Next.js executable and a complete npm cache.
The offline checks used Vitest 3.2.4 and a compatible cached runtime. The
locked install, full browser suite, CSS layout and hardware performance still
need verification. In a clean checkout with Node 22 and package access, run

```bash
npm ci
npm run scenario:validate
npm test
npm run lint
npx playwright install chromium
npm run test:e2e
NEXT_OUTPUT=export NEXT_PUBLIC_BASE_PATH=/civil-war-website npm run build
```

Check the static export under `/civil-war-website/`. Confirm the GLB and
all six WebP files resolve there. In a desktop browser and on a phone,
exercise orbit, tap a unit, drag the clock through sunset and return to the
map. Check chip visibility, the house note, reduced motion and the no-WebGL
fallback. Profile the close grass and shadows on a phone before increasing
detail. Publish from the source branch only after release approval.
