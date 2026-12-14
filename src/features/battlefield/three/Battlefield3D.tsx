"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import { createProjection } from "@/features/battlefield/engine/projection";
import { Armies3D } from "@/features/battlefield/three/armies3d";
import { loadFieldAssets, type FieldAssets } from "@/features/battlefield/three/fieldAssets";
import { Effects3D } from "@/features/battlefield/three/effects3d";
import { BattlefieldWorld } from "@/features/battlefield/three/scene3d";
import { frameVantage, riverVantage, vantagePoints, type Vantage } from "@/features/battlefield/three/viewpoints";
import { shotAt } from "../walkthrough/story";
import type { WalkthroughPlayer } from "../walkthrough/player";
import { buildIntensityCurve, intensityAt } from "@/lib/battle/intensity";
import { useBattleStore } from "@/lib/battle/store";
import { nightness } from "@/lib/battle/time";
import type { ScenarioDataBundle } from "@/lib/battle/types";

interface Battlefield3DProps {
  bundle: ScenarioDataBundle;
  reducedMotion: boolean;
  film?: WalkthroughPlayer | null;
  initialVantage?: "house" | "ranks";
}

function HouseHistory() {
  return (
    <details className="house-history">
      <summary>Inside the Carter House</summary>
      <p>
        General Jacob Cox used the parlor as his headquarters. Below him, the Carters,
        their neighbors and people the Carters enslaved sheltered in the cellar.
      </p>
      <p>
        The fanlight and stepped gables follow the architectural record. A family
        account describes the cedar shingles. The path, trees, wall and locations
        of the farm buildings are approximate.
      </p>
      <a href="https://boft.org/carter-house-history" target="_blank" rel="noreferrer">House history</a>
      <a href="https://www.loc.gov/item/tn0164/" target="_blank" rel="noreferrer">Survey drawings</a>
      <a href="https://www.tn.gov/content/dam/tn/environment/archaeology/documents/reportofinvestigations/arch_roi14_carter_house_2010.pdf#page=37" target="_blank" rel="noreferrer">Archaeology report</a>
    </details>
  );
}

export default function Battlefield3D({ bundle, reducedMotion, initialVantage = "ranks", film }: Battlefield3DProps) {
  const filmRef = useRef(film);
  useLayoutEffect(() => { filmRef.current = film; }, [film]);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [assets, setAssets] = useState<FieldAssets | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [activeVantage, setActiveVantage] = useState<string>(initialVantage);
  const applyVantageRef = useRef<(vantage: Vantage) => void>(() => {});

  const reducedMotionRef = useRef(reducedMotion);
  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  const vantages = useMemo(
    () => vantagePoints(createProjection(bundle.manifest.bounds)),
    [bundle.manifest.bounds],
  );

  useEffect(() => {
    const controller = new AbortController();
    let resources: FieldAssets | undefined;
    void loadFieldAssets(controller.signal).then((kit) => {
      if (controller.signal.aborted) {
        kit.dispose();
        return;
      }
      resources = kit;
      setAssets(kit);
    });
    return () => {
      controller.abort();
      resources?.dispose();
    };
  }, []);

  useEffect(() => {
    if (!assets) return;
    const mount = mountRef.current;
    if (!mount) {
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      setWebglFailed(true);
      return;
    }

    const scene = new THREE.Scene();
    const intensityCurve = buildIntensityCurve(bundle.casualtyTimeline);
    const world = new BattlefieldWorld(bundle, scene, assets);
    const armies = new Armies3D(bundle, world.terrainModel, world.batteries, assets);
    const effects = new Effects3D();
    scene.add(armies.group);
    scene.add(effects.group);

    const camera = new THREE.PerspectiveCamera(
      55,
      mount.clientWidth / Math.max(1, mount.clientHeight),
      0.22,
      16000,
    );

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setPixelRatio(Math.min(mount.clientWidth < 760 ? 1.35 : 1.6, window.devicePixelRatio || 1));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = "none";

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.51;
    controls.screenSpacePanning = false;
    controls.minDistance = 2;
    controls.maxDistance = 5200;
    controls.zoomSpeed = 1.1;

    let tracking: Vantage | null = null;
    // Reconstruct both eye and target from the current moment on every seek.
    // A fixed eye with a moving target would leave the ranks within seconds.
    const positionCamera = (vantage: Vantage, lens = camera, zoom = 1) => {
      const unit = vantage.followFormationId && armies.worldPositionOf(vantage.followFormationId);
      const ox = unit ? unit.x : 0;
      const oz = unit ? unit.z : 0;
      const { position: eye, target } = vantage;
      const framing = frameVantage(vantage, lens.aspect, unit ? unit.heading : undefined);
      const x = ox + framing.x, z = oz + framing.z;
      if (lens.zoom !== framing.zoom * zoom) {
        lens.zoom = framing.zoom * zoom;
        lens.updateProjectionMatrix();
      }
      lens.position.set(x, world.groundHeight(x, z) + eye.y, z);
      const tx = ox + framing.targetX, tz = oz + framing.targetZ;
      const ty = world.groundHeight(tx, tz) + target.y;
      if (lens === camera) controls.target.set(tx, ty, tz);
      else lens.lookAt(tx, ty, tz);
    };
    const applyVantage = (vantage: Vantage) => {
      // Clear residual inertia from the last free orbit before framing the shot.
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = !reducedMotionRef.current;
      tracking = vantage;
      positionCamera(vantage);
      controls.update();
    };
    applyVantageRef.current = applyVantage;
    armies.update(useBattleStore.getState().simulationState.simTimeMs, camera.position, reducedMotionRef.current);
    applyVantage(vantages.find(({ id }) => id === initialVantage) ?? vantages[0]);

    const onControlStart = () => {
      tracking = null;
      setActiveVantage("");
    };
    controls.addEventListener("start", onControlStart);

    // Click-to-inspect: raycast the army meshes.
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downAt: { x: number; y: number } | null = null;

    const onPointerDown = (event: PointerEvent) => {
      downAt = { x: event.clientX, y: event.clientY };
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!downAt) {
        return;
      }
      const moved = Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y);
      downAt = null;
      if (moved > 6) {
        return;
      }

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(armies.raycastTargets, false);

      const hit = hits[0];
      const store = useBattleStore.getState();
      if (hit && hit.instanceId !== undefined) {
        const formationId = armies.formationAt(hit.object, hit.instanceId);
        store.selectFormation(formationId);
      } else {
        store.selectFormation(null);
      }
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    // Use the same renderer and model. The visitor's orbit and tracking
    // target stay intact on the original camera while this lens is active.
    const lens = camera.clone();
    const shots = [...vantages, riverVantage(world.terrainModel.projection)];
    let previousTime = -1;
    let previousShot = "";
    let motion = false;
    let lost = false;
    const onLoss = (event: Event) => {
      event.preventDefault();
      lost = true;
      filmRef.current?.reportLive(false);
    };
    const onRestore = () => { lost = false; previousShot = ""; };
    renderer.domElement.addEventListener("webglcontextlost", onLoss);
    renderer.domElement.addEventListener("webglcontextrestored", onRestore);
    const resizeObserver = new ResizeObserver(() => {
      const width = mount.clientWidth;
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = lens.aspect = width / height;
      camera.updateProjectionMatrix();
      lens.updateProjectionMatrix();
      previousShot = "";
      renderer.setSize(width, height);
    });
    resizeObserver.observe(mount);

    let rafId = 0;
    let lastFrame = 0;

    const frame = (now: number) => {
      const dtMs = lastFrame === 0 ? 16 : Math.min(90, now - lastFrame);
      lastFrame = now;

      const player = filmRef.current;
      if (player) {
        rafId = requestAnimationFrame(frame);
        if (lost || !assets.models.Carter) return;
        const seconds = player.readTime();
        const { current, progress } = shotAt(seconds);
        const reduced = reducedMotionRef.current;
        if (previousShot === current.still && motion === reduced &&
            (reduced || previousTime === seconds)) return;
        const view = shots.find((point) => point.id === current.view);
        if (!view) return;
        effects.group.visible = false;
        if (previousShot !== current.still) armies.update(current.time, lens.position, true);
        // Slow optical push. The model clock is fixed for each tableau.
        const ease = progress * progress * (3 - 2 * progress);
        positionCamera(view, lens, reduced ? 1 : 1 + ease * .075);
        armies.update(current.time, lens.position, true);
        world.updateLighting(current.time, 0, lens.position, true);
        renderer.render(scene, lens);
        player.reportLive(true);
        previousShot = current.still;
        previousTime = seconds;
        motion = reduced;
        return;
      }
      previousShot = "";
      effects.group.visible = true;
      const store = useBattleStore.getState();
      const { simulationState } = store;

      if (simulationState.isPlaying) {
        store.advanceTimeline(dtMs);
      }

      const timeMs = useBattleStore.getState().simulationState.simTimeMs;

      const reduced = reducedMotionRef.current;
      armies.update(timeMs, camera.position, reduced);
      if (tracking) positionCamera(tracking);
      controls.enableDamping = !reduced;
      controls.update();
      const eye = camera.position;
      const floor = Math.max(world.groundHeight(eye.x, eye.z), -5.1) + 1.4;
      if (eye.y < floor) {
        eye.y = floor;
        camera.lookAt(controls.target);
      }
      // On a large scrub the eye can cross the detail radius in one frame.
      armies.update(timeMs, eye, reduced);
      world.updateLighting(timeMs, dtMs, camera.position, reducedMotionRef.current);

      const night = nightness(timeMs);
      effects.update(
        dtMs,
        armies.fronts,
        armies.gunSlots,
        (x, y) => world.groundHeight(x, y),
        intensityAt(intensityCurve, timeMs),
        night,
        reducedMotionRef.current,
      );

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("webglcontextlost", onLoss);
      renderer.domElement.removeEventListener("webglcontextrestored", onRestore);
      controls.removeEventListener("start", onControlStart);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      world.dispose();
      armies.dispose();
      effects.dispose();
      renderer.dispose();
      // dispose() frees three.js caches but leaves the GL context alive until
      // GC; browsers cap live contexts, so release it now — mode toggles
      // mount/unmount this component repeatedly.
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [assets, bundle, initialVantage, vantages]);

  if (webglFailed) {
    return (
      <div className="webgl-fallback" data-testid="webgl-fallback">
        <div className="house-plate" role="img" aria-label="Reconstruction of the Carter House seen from the east"
          style={{ backgroundImage: `url("${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/field/carter.webp")` }}
        />
        <div className="fallback-label">
          <h3>Carter House</h3>
          <p>Still reconstruction · 3D view unavailable</p>
          <p>Choose Explore to use the interactive map.</p>
        </div>
        <HouseHistory />
      </div>
    );
  }

  return (
    <div className="stage-3d" data-testid="battlefield-3d">
      <div ref={mountRef} className="mount-3d" data-models={assets ? Object.keys(assets.models).length : 0} />
      {!assets && <div className="status-veil" role="status">Loading the field…</div>}
      <div className="vantage-chips" role="group" aria-label="Vantage points">
        {vantages.map((vantage) => (
          <button
            key={vantage.id}
            type="button"
            className={activeVantage === vantage.id ? "active" : ""}
            disabled={!assets}
            aria-pressed={activeVantage === vantage.id}
            data-testid={`vantage-${vantage.id}`}
            onClick={() => {
              setActiveVantage(vantage.id);
              applyVantageRef.current(vantage);
            }}
          >
            {vantage.label}
          </button>
        ))}
      </div>
      {activeVantage === "house" && assets && (
        <>
          {!assets.models.Carter && (
            <p className="model-warning" role="status">Showing a simplified building. The detailed model could not load.</p>
          )}
          <HouseHistory />
        </>
      )}
      <p className="figure-legend">
        Drag to orbit · Scroll to zoom · Select a formation<br />
        One figure represents about 18 infantry or 24 riders.
      </p>
    </div>
  );
}

