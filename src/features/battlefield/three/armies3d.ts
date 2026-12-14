import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { createRng } from "@/features/battlefield/engine/rand";
import { dustMaterial, figureMaterial } from "@/features/battlefield/three/figureMaterial";
import type { FieldAssets } from "@/features/battlefield/three/fieldAssets";
import type { BatteryDef } from "@/features/battlefield/three/scene3d";
import { TerrainModel } from "@/features/battlefield/three/heightfield";
import {
  cavalryBlock,
  figureCount,
  infantryLine,
  offsetToWorld,
  type FigureOffset,
} from "@/features/battlefield/three/troopLayout";
import { casualtiesAtTime, interpolateFormationPositions } from "@/lib/battle/interpolation";
import { nightness } from "@/lib/battle/time";
import type { Formation, ScenarioDataBundle } from "@/lib/battle/types";

const MEN_PER_FIGURE = 18;
const TROOPERS_PER_FIGURE = 24;
const MAX_FIGURES_PER_FORMATION = 320;
const FIGURE_SCALE = 1;
const DETAIL_RADIUS = 78;

interface MarchSegment {
  from: number;
  to: number;
  phase: number;
  rate: number;
}

// Keep a readable walk in accelerated battle time. Accumulate phase only
// across moving intervals, so pausing, rewinding and revisiting a timestamp
// all reproduce the same pose. Stationary formations plant both feet.
function marchTrack(bundle: ScenarioDataBundle, formation: Formation) {
  const result: MarchSegment[] = [];
  const frames = bundle.movementKeyframes
    .map((f) => ({ at: Date.parse(f.timestamp), atUnit: f.positions.find((p) => p.formationId === formation.id) }))
    .sort((a, b) => a.at - b.at);
  let phase = 0;
  for (let i = 1; i < frames.length; i++) {
    const { at: from, atUnit: start } = frames[i - 1];
    const { at: to, atUnit: end } = frames[i];
    if (!start || !end || to <= from) continue;
    const moving = start.lat !== end.lat || start.lng !== end.lng;
    const rate = moving ? (formation.arm === "cavalry" ? 4.85 : 5.72) / 360000 : 0;
    result.push({ from, to, phase, rate });
    phase += (to - from) * rate;
  }
  return result;
}

export interface FrontPoint {
  x: number;
  y: number;
  z: number;
  heading: number;
  frontage: number;
  side: "Union" | "Confederate";
}

interface FallenAnchor {
  timeMs: number;
  x: number;
  y: number;
  rotation: number;
}

interface FormationPose {
  x: number;
  y: number;
  z: number;
  heading: number;
}

interface FormationRuntime {
  formation: Formation;
  track: MarchSegment[];
  seed: number;
  offsets: FigureOffset[];
  fallenAnchors: FallenAnchor[];
}

// Low-resolution silhouettes keep the hat, the split between the legs and
// the rider distinct even beyond the high-detail circle. Pigments are
// shared by side, so a distant horse keeps its own coat colour.
function distantFigure(mounted: boolean, federal: boolean) {
  const coat = federal ? 0x283f5c : 0x847666;
  const trousers = federal ? 0x6e8398 : 0x6f6155;
  const hide = 0x754632, boot = 0x342921, skin = 0x825736;
  const positions: number[] = [], colours: number[] = [], indices: number[] = [];
  const tint = new THREE.Color();
  function taper(color: number, ...sections: Array<[number, number, number, number, number]>) {
    const first = positions.length / 3;
    tint.setHex(color);
    // Five vertices around each cross section, including an off-axis point
    // on the front to keep the silhouette readable at grazing angles.
    for (const [x, y, z, rx, rz] of sections) {
      const ring = positions.length / 3;
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * .4 * i;
        positions.push(x + rx * Math.cos(a), y, z + rz * Math.sin(a));
        colours.push(tint.r, tint.g, tint.b);
        const p = ring + i, q = ring + (i + 1) % 5;
        if (ring !== first) indices.push(p-5, p, q, p-5, q, q-5);
      }
    }
    const last = positions.length / 3 - 5;
    for (let i = 1; i < 4; i++) indices.push(first, first+i, first+i+1, last, last+i+1, last+i);
  }
  const h = mounted ? .56 : 0;
  if (mounted) {
    taper(hide, [0,.79,0,.8,.24], [0,1.23,0,1.16,.414], [0,1.6,0,.97,.277]);
    taper(hide, [.6,1.24,0,.36,.32], [1,2.099,0,.21,.135]);
    taper(hide, [1.38,1.57,0,.153,.102], [1.08,2.092,0,.18,.147]);
    taper(boot, [-1.22,.224,0,.118,.086], [-.91,1.47,0,.096,.11]);
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        taper(boot, [.68*end+.13*side,.01,.17*side,.077,.057], [.65*end,1.15,.18*side,.121,.091]);
      }
    }
  } else {
    for (const side of [-1, 1]) {
      taper(trousers, [.11*side,0,.094*side,.095,.083], [0,.83,.094*side,.13,.116]);
    }
    taper(boot, [-.162,1.057,0,.108,.192], [-.179,1.417,0,.126,.19]);
  }
  taper(coat, [0,.707+h,0,.195,.235], [.029,1.379+h,0,.21,.326], [.043,1.511+h,0,.125,.196]);
  taper(skin, [.061,1.46+h,0,.1,.081], [.05,1.72+h,0,.13,.12]);
  taper(federal ? coat : boot, [.06,1.68+h,0,.193,.16], [.06,1.829+h,0,.119,.094]);
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function cannonGeometry(): THREE.BufferGeometry {
  const barrel = new THREE.CylinderGeometry(0.17, 0.23, 2.6, 8);
  barrel.rotateZ(Math.PI / 2);
  barrel.rotateY(Math.PI);
  barrel.translate(0.4, 1.15, 0);
  const wheelLeft = new THREE.CylinderGeometry(0.78, 0.78, 0.14, 10);
  wheelLeft.rotateX(Math.PI / 2);
  wheelLeft.translate(0, 0.78, 0.75);
  const wheelRight = wheelLeft.clone();
  wheelRight.translate(0, 0, -1.5);
  const axle = new THREE.CylinderGeometry(0.09, 0.09, 1.6, 6);
  axle.rotateX(Math.PI / 2);
  axle.translate(0, 0.78, 0);
  const trail = new THREE.BoxGeometry(1.9, 0.2, 0.3);
  trail.translate(-1.15, 0.5, 0);
  return mergeGeometries([barrel, wheelLeft, wheelRight, axle, trail]);
}

function fallenGeometry(): THREE.BufferGeometry {
  const body = new THREE.BoxGeometry(1.75, 0.28, 0.55);
  body.translate(0, 0.14, 0);
  return body;
}

interface ArmyMeshSet {
  mesh: THREE.InstancedMesh;
  formationByInstance: string[];
  gait?: THREE.InstancedBufferAttribute;
  cursor: number;
}

/**
 * Instanced armies: infantry and cavalry figures laid out in ranks at their
 * interpolated positions, artillery at the batteries, and the fallen left
 * where the line stood when they dropped.
 */
export class Armies3D {
  readonly group = new THREE.Group();

  private runtimes = new Map<string, FormationRuntime>();
  private sets: Record<string, ArmyMeshSet>;
  private fallen: THREE.InstancedMesh;
  private shade: THREE.InstancedMesh;
  private dust: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private cannons: THREE.InstancedMesh;
  private lastEye = new THREE.Vector3(Infinity, Infinity, Infinity);
  private lastReduced = false;
  private lastUpdateTime = Number.NaN;
  private worldByFormation = new Map<string, FormationPose>();
  private disposables: Array<{ dispose(): void }> = [];
  private globalFinalCasualties: number;
  private frontPoints: FrontPoint[] = [];

  constructor(
    private bundle: ScenarioDataBundle,
    private terrain: TerrainModel,
    batteries: BatteryDef[],
    assets: FieldAssets,
  ) {
    const cannon = this.track(cannonGeometry());
    const fallen = this.track(fallenGeometry());

    const silhouettes = this.track(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const fallenMaterial = this.track(
      new THREE.MeshLambertMaterial({ color: 0x3d3628, transparent: true, opacity: 0.85 }),
    );
    const cannonMaterial = this.track(new THREE.MeshLambertMaterial({ color: 0x3a3f34 }));

    const capacity = (arm: "infantry" | "cavalry", side: "Union" | "Confederate") =>
      this.bundle.formations
        .filter((formation) => (formation.arm ?? "infantry") === arm && formation.side === side)
        .reduce(
          (sum, formation) =>
            sum
            + figureCount(
              formation.strengthEstimate,
              arm === "infantry" ? MEN_PER_FIGURE : TROOPERS_PER_FIGURE,
              MAX_FIGURES_PER_FORMATION,
            ),
          0,
        );

    const makeSet = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      count: number,
      varied: boolean,
      name: string,
    ): ArmyMeshSet => {
      const mesh = this.track(new THREE.InstancedMesh(geometry, material, Math.max(1, count)));
      mesh.name = name;
      mesh.count = 0;
      mesh.frustumCulled = false;

      const color = new THREE.Color();
      const rng = createRng(count * 977 + 5);
      for (let index = 0; index < Math.max(1, count); index += 1) {
        const shade = varied ? .81 + rng() * .34 : 1;
        color.setScalar(shade);
        mesh.setColorAt(index, color);
      }

      this.group.add(mesh);
      return { mesh, formationByInstance: [], cursor: 0 };
    };

    this.sets = {};
    const wool = this.track(figureMaterial(false, false));
    const saddle = this.track(figureMaterial(true, false));
    const woolDepth = this.track(figureMaterial(false, true));
    const saddleDepth = this.track(figureMaterial(true, true));
    for (const side of ["Union", "Confederate"] as const) {
      for (const arm of ["infantry", "cavalry"] as const) {
        const mounted = arm === "cavalry";
        const distant = this.track(distantFigure(mounted, side === "Union"));
        this.sets[`${arm}-${side}`] = makeSet(
          distant, silhouettes, capacity(arm, side), true, `${arm}-${side.toLowerCase()}`,
        );
        const geometry = mounted
          ? assets.models[side === "Union" ? "FederalRider" : "VolunteerRider"]
          : assets.models[side === "Union" ? "Federal" : "Volunteer"];
        if (!geometry) continue;
        if (!geometry.hasAttribute("_part")) {
          // A cached model from the previous release is still drawable.
          geometry.setAttribute("_part", new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count), 1));
        }
        const key = `${arm}-${side}-near`;
        const set = makeSet(geometry, mounted ? saddle : wool, capacity(arm, side), false, key);
        set.gait = new THREE.InstancedBufferAttribute(new Float32Array(set.mesh.instanceMatrix.count * 4), 4);
        set.mesh.customDepthMaterial = mounted ? saddleDepth : woolDepth;
        geometry.setAttribute("gait", set.gait);
        set.mesh.castShadow = true;
        set.mesh.receiveShadow = true;
        this.sets[key] = set;
      }
    }

    // Soft contact under each body also works at dusk and on hardware
    // without a local sun shadow. One instanced pass, no texture fetches.
    const bed = this.track(new THREE.PlaneGeometry(2, 2));
    bed.rotateX(-Math.PI * .5);
    const occlusion = this.track(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `
        varying vec2 across;
        void main() {
          across = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 across;
        void main() {
          float shade = max(0., 1. - dot(across,across));
          gl_FragColor = vec4(.016,.013,.011,.55*shade*shade);
        }`,
    }));
    const slots = Object.values(this.sets).reduce((sum, set) =>
      sum + (set.gait ? set.mesh.instanceMatrix.count : 0), 0);
    this.shade = this.track(new THREE.InstancedMesh(bed, occlusion, Math.max(1, slots)));
    this.shade.name = "contact-shade";
    this.shade.frustumCulled = false;
    this.shade.count = 0;
    this.group.add(this.shade);
    this.dust = this.track(new THREE.InstancedMesh(
      this.track(new THREE.PlaneGeometry(2, 2)), this.track(dustMaterial()), Math.max(1, slots),
    ));
    this.dust.name = "trail-dust";
    this.dust.count = 0;
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 1;
    this.group.add(this.dust);

    const totalFallenCapacity = 900;
    this.fallen = this.track(new THREE.InstancedMesh(fallen, fallenMaterial, totalFallenCapacity));
    this.fallen.name = "fallen";
    this.fallen.count = 0;
    this.fallen.frustumCulled = false;
    this.group.add(this.fallen);

    // Artillery: guns spread just behind each battery point, facing the enemy.
    const gunSlots: Array<{ x: number; y: number; heading: number }> = [];
    for (const battery of batteries) {
      const facing = battery.side === "Union" ? Math.PI / 2 : -Math.PI / 2;
      for (let gun = 0; gun < battery.guns; gun += 1) {
        const spread = (gun - (battery.guns - 1) / 2) * 22;
        gunSlots.push({
          x: battery.point.x + Math.cos(facing + Math.PI / 2) * spread,
          y: battery.point.y + Math.sin(facing + Math.PI / 2) * spread,
          heading: facing,
        });
      }
    }

    this.cannons = this.track(
      new THREE.InstancedMesh(cannon, cannonMaterial, Math.max(1, gunSlots.length)),
    );
    this.cannons.name = "cannons";
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const axisY = new THREE.Vector3(0, 1, 0);
    gunSlots.forEach((slot, index) => {
      quaternion.setFromAxisAngle(axisY, -slot.heading);
      matrix.compose(
        new THREE.Vector3(slot.x, this.terrain.elevation(slot.x, slot.y), slot.y),
        quaternion,
        new THREE.Vector3(1.5, 1.5, 1.5),
      );
      this.cannons.setMatrixAt(index, matrix);
    });
    this.cannons.count = gunSlots.length;
    this.cannons.instanceMatrix.needsUpdate = true;
    this.group.add(this.cannons);
    this.gunSlots = gunSlots;

    this.globalFinalCasualties =
      bundle.casualtyTimeline[bundle.casualtyTimeline.length - 1]?.cumulativeCasualties ?? 1;

    for (const formation of bundle.formations) {
      this.runtimes.set(formation.id, {
        formation,
        track: marchTrack(bundle, formation),
        seed: this.runtimes.size * 179,
        offsets: [],
        fallenAnchors: this.computeFallenAnchors(formation),
      });
    }
  }

  gunSlots: Array<{ x: number; y: number; heading: number }> = [];

  private track<T extends { dispose(): void }>(resource: T): T {
    this.disposables.push(resource);
    return resource;
  }

  /**
   * Where and when each fallen figure dropped: times come from inverting the
   * cumulative casualty curve, positions from the formation's location at
   * that moment. Static per battle, so computed once.
   */
  private computeFallenAnchors(formation: Formation): FallenAnchor[] {
    const losses = formation.casualtyEstimate ?? 0;
    const figures = Math.floor(losses / MEN_PER_FIGURE / 2.4);
    if (figures <= 0) {
      return [];
    }

    const ticks = [...this.bundle.casualtyTimeline]
      .sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
    if (ticks.length < 2) {
      return [];
    }

    const final = ticks[ticks.length - 1].cumulativeCasualties;
    const anchors: FallenAnchor[] = [];

    for (let index = 0; index < figures; index += 1) {
      const target = ((index + 0.5) / figures) * final;
      let fallTime = Date.parse(ticks[ticks.length - 1].time);

      for (let seg = 0; seg < ticks.length - 1; seg += 1) {
        const a = ticks[seg];
        const b = ticks[seg + 1];
        if (target >= a.cumulativeCasualties && target <= b.cumulativeCasualties) {
          const span = Math.max(1, b.cumulativeCasualties - a.cumulativeCasualties);
          const blend = (target - a.cumulativeCasualties) / span;
          fallTime = Date.parse(a.time) + (Date.parse(b.time) - Date.parse(a.time)) * blend;
          break;
        }
      }

      const at = interpolateFormationPositions(fallTime, this.bundle.movementKeyframes)
        .find((entry) => entry.formationId === formation.id);
      if (!at) {
        continue;
      }

      const anchor = this.terrain.projection.toWorld(at.lat, at.lng);
      anchors.push({
        timeMs: fallTime,
        x: anchor.x + Math.sin(fallTime / 977 + anchor.x) * 34,
        y: anchor.y + Math.cos(fallTime / 613 + anchor.y) * 22,
        rotation: Math.sin(index * 7.3) * Math.PI,
      });
    }

    return anchors;
  }

  private headingOf(
    formationId: string,
    beforeById: Map<string, { lat: number; lng: number }>,
    afterById: Map<string, { lat: number; lng: number }>,
  ): number {
    const before = beforeById.get(formationId);
    const after = afterById.get(formationId);

    if (before && after) {
      const a = this.terrain.projection.toWorld(before.lat, before.lng);
      const b = this.terrain.projection.toWorld(after.lat, after.lng);
      if (Math.hypot(b.x - a.x, b.y - a.y) > 2) {
        return Math.atan2(b.y - a.y, b.x - a.x);
      }
    }

    const formation = this.runtimes.get(formationId)?.formation;
    // Facing the opposing army: Union south (+y), Confederates north (-y).
    return formation?.side === "Union" ? Math.PI / 2 : -Math.PI / 2;
  }

  /** Which formation a raycast hit belongs to. */
  formationAt(mesh: THREE.Object3D, instanceId: number): string | null {
    for (const set of Object.values(this.sets)) {
      if (set.mesh === mesh) {
        return set.formationByInstance[instanceId] ?? null;
      }
    }
    return null;
  }

  get raycastTargets(): THREE.Object3D[] {
    return Object.values(this.sets).map((set) => set.mesh);
  }

  get fronts(): FrontPoint[] {
    return this.frontPoints;
  }

  /**
   * Ground-level world position of a formation as of the last update() — lets
   * the camera follow a formation without repeating the interpolation.
   */
  worldPositionOf(formationId: string): FormationPose | null {
    return this.worldByFormation.get(formationId) ?? null;
  }

  /** Rebuild instance transforms for the given sim time (no-op if unchanged). */
  update(timeMs: number, eye: THREE.Vector3, reducedMotion = false) {
    if (reducedMotion === this.lastReduced && timeMs === this.lastUpdateTime && eye.distanceToSquared(this.lastEye) < 4) {
      return;
    }
    this.lastReduced = reducedMotion;
    this.lastUpdateTime = timeMs;
    this.lastEye.copy(eye);

    const positions = interpolateFormationPositions(timeMs, this.bundle.movementKeyframes);

    // Heading needs the field a half hour either side of now. Those two
    // interpolations are identical for every formation, so run them once per
    // frame and index the results instead of per-formation (was O(F^2)).
    const headingWindowMs = 30 * 60 * 1000;
    const beforeById = new Map(
      interpolateFormationPositions(timeMs - headingWindowMs, this.bundle.movementKeyframes)
        .map((entry) => [entry.formationId, entry] as const),
    );
    const afterById = new Map(
      interpolateFormationPositions(timeMs + headingWindowMs, this.bundle.movementKeyframes)
        .map((entry) => [entry.formationId, entry] as const),
    );

    const globalNow = casualtiesAtTime(this.bundle.casualtyTimeline, timeMs).value;
    const casualtyRatio = globalNow / Math.max(1, this.globalFinalCasualties);

    for (const set of Object.values(this.sets)) {
      set.cursor = 0;
      set.formationByInstance.length = 0;
    }
    this.frontPoints.length = 0;
    this.worldByFormation.clear();

    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const fallenQuaternion = new THREE.Quaternion();
    const axisY = new THREE.Vector3(0, 1, 0);
    const scale = new THREE.Vector3(FIGURE_SCALE, FIGURE_SCALE, FIGURE_SCALE);
    const placement = new THREE.Vector3();
    let fallenCursor = 0;
    let contacts = 0;
    let trails = 0;
    const sun = 1 - nightness(timeMs);
    this.dust.material.uniforms.light.value = sun;
    this.dust.material.uniforms.drift.value = (timeMs - Date.parse(this.bundle.manifest.timeStart)) / 1250000;
    const shadow = new THREE.Matrix4();

    for (const position of positions) {
      const runtime = this.runtimes.get(position.formationId);
      if (!runtime) {
        continue;
      }

      const formation = runtime.formation;
      const arm = formation.arm ?? "infantry";
      const setKey = `${arm}-${formation.side}`;
      const distant = this.sets[setKey];
      const near = this.sets[setKey + "-near"];
      if (!distant) {
        continue;
      }

      const losses = (formation.casualtyEstimate ?? 0) * casualtyRatio;
      const remaining = Math.max(0.2, 1 - losses / Math.max(1, formation.strengthEstimate));
      const perFigure = arm === "infantry" ? MEN_PER_FIGURE : TROOPERS_PER_FIGURE;
      const fullCount = figureCount(formation.strengthEstimate, perFigure, MAX_FIGURES_PER_FORMATION);
      const count = Math.max(3, Math.round(fullCount * remaining));

      if (runtime.offsets.length !== fullCount) {
        runtime.offsets = arm === "infantry" ? infantryLine(fullCount) : cavalryBlock(fullCount);
      }

      const center = this.terrain.projection.toWorld(position.lat, position.lng);
      const heading = this.headingOf(formation.id, beforeById, afterById);
      this.worldByFormation.set(formation.id, {
        heading,
        x: center.x,
        y: this.terrain.elevation(center.x, center.y),
        z: center.y,
      });
      const leg = runtime.track.find((s) => timeMs >= s.from && timeMs < s.to);
      const phase = leg ? leg.phase + (timeMs - leg.from) * leg.rate : 0;
      const moving = !reducedMotion && leg?.rate ? 1 : 0;
      for (let index = 0; index < count; index += 1) {
        // Thin both ranks uniformly, keeping the camera and frontage centred.
        const file = Math.floor((index + 0.5) * fullCount / count);
        const world = offsetToWorld(center.x, center.y, heading, runtime.offsets[file]);
        const ground = this.terrain.elevation(world.x, world.y);
        placement.set(world.x, ground, world.y);
        const set = near && placement.distanceToSquared(eye) < DETAIL_RADIUS ** 2 ? near : distant;
        const id = file + runtime.seed;
        const build = .5 + .5 * Math.sin(id * 23.97);
        const shade = .5 + .5 * Math.sin(id * 175.41);
        quaternion.setFromAxisAngle(axisY, -heading + .205 * (shade - .5));
        const size = FIGURE_SCALE * (.947 + .097 * build);
        scale.set(size, size, size * (.87 + .214 * shade));
        matrix.compose(placement, quaternion, scale);
        if (moving && sun > .02 && file % 2 === 0 && placement.distanceToSquared(eye) < 165 ** 2) {
          const size = (arm === "cavalry" ? 1.41 : 1) * (.85 + .61*build);
          const d = 1.26 * size;
          shadow.makeScale(2.79*size, .82*size, .1 + 47*shade);
          shadow.setPosition(world.x - d*Math.cos(heading), ground + .38*size, world.y - d*Math.sin(heading));
          this.dust.setMatrixAt(trails++, shadow);
        }
        if (set.gait) {
          set.gait.setXYZW(set.cursor, (phase + id * 2.398) % (Math.PI * 2), moving, shade, build);
          if (placement.distanceToSquared(eye) < 45 ** 2) {
            // Rest the ellipse on the local tangent of a slope.
            const length = arm === "cavalry" ? 1.65 : .69;
            const width = arm === "cavalry" ? .86 : .51;
            const dx = this.terrain.elevation(world.x + 1, world.y) - ground;
            const dz = this.terrain.elevation(world.x, world.y + 1) - ground;
            shadow.makeRotationY(-heading);
            shadow.scale(scale.set(length, 1, width));
            const m = shadow.elements;
            m[1] = dx * m[0] + dz * m[2];
            m[9] = dx * m[8] + dz * m[10];
            shadow.setPosition(world.x, ground + .024, world.y);
            this.shade.setMatrixAt(contacts++, shadow);
          }
        }
        set.mesh.setMatrixAt(set.cursor, matrix);
        set.formationByInstance[set.cursor] = formation.id;
        set.cursor += 1;
      }

      const frontage = Math.min(
        520,
        (Math.ceil(fullCount / (arm === "infantry" ? 2 : 3)) - 1) * (arm === "infantry" ? 4.2 : 7.5),
      );

      if (position.engaged) {
        const frontX = center.x + Math.cos(heading) * 14;
        const frontY = center.y + Math.sin(heading) * 14;
        this.frontPoints.push({
          x: frontX,
          y: this.terrain.elevation(frontX, frontY) + 1.6,
          z: frontY,
          heading,
          frontage: frontage * remaining,
          side: formation.side,
        });
      }

      scale.setScalar(FIGURE_SCALE);
      // The fallen: fixed where the line stood at the moment each dropped.
      for (const anchor of runtime.fallenAnchors) {
        if (anchor.timeMs > timeMs || fallenCursor >= this.fallen.instanceMatrix.count) {
          continue;
        }

        fallenQuaternion.setFromAxisAngle(axisY, anchor.rotation);
        placement.set(anchor.x, this.terrain.elevation(anchor.x, anchor.y) + 0.1, anchor.y);
        matrix.compose(placement, fallenQuaternion, scale);
        this.fallen.setMatrixAt(fallenCursor, matrix);
        fallenCursor += 1;
      }
    }

    for (const set of Object.values(this.sets)) {
      set.mesh.count = set.cursor;
      if (set.gait) set.gait.needsUpdate = true;
      // Three caches this sphere on the first pick, even as a line moves or switches LOD.
      set.mesh.boundingSphere = null;
      set.mesh.instanceMatrix.needsUpdate = true;
    }
    this.dust.count = trails;
    this.dust.instanceMatrix.needsUpdate = true;
    this.shade.count = contacts;
    this.shade.instanceMatrix.needsUpdate = true;
    this.fallen.count = fallenCursor;
    this.fallen.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const resource of this.disposables) {
      resource.dispose();
    }
    this.disposables.length = 0;
  }
}
