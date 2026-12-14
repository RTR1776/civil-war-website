import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import type { WorldPoint } from "@/features/battlefield/engine/projection";
import { createRng, randBetween } from "@/features/battlefield/engine/rand";
import { TerrainModel } from "@/features/battlefield/three/heightfield";
import type { FieldAssets } from "@/features/battlefield/three/fieldAssets";
import { carterMaterial, fallenLeaves, groundDetail, Meadow, NearGround, soilMaterial } from "@/features/battlefield/three/landscape";
import { Sky3D } from "@/features/battlefield/three/sky3d";
import type { ScenarioDataBundle } from "@/lib/battle/types";

export interface BatteryDef {
  point: WorldPoint;
  guns: number;
  side: "Union" | "Confederate";
}

interface PaintablePath {
  points: WorldPoint[];
  styleKey: string;
  category: string;
}

const TERRAIN_SEGMENTS_X = 448;
const TERRAIN_SEGMENTS_Y = 224;

// Fog keyframe color, reused every frame. Sky colors live in sky3d.ts.
const OPEN_SKY = new THREE.Color(0xb6c8da);
const NIGHT_FILL = new THREE.Color(0x879bc6);
const FOG_HAZE = new THREE.Color(0x879296);

function samplePolyline(points: readonly WorldPoint[], stepM: number): Array<{ point: WorldPoint; heading: number }> {
  const samples: Array<{ point: WorldPoint; heading: number }> = [];

  for (let index = 0; index < points.length - 1; index += 1) {
    const a = points[index];
    const b = points[index + 1];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const heading = Math.atan2(b.y - a.y, b.x - a.x);
    const steps = Math.max(1, Math.floor(length / stepM));

    for (let step = 0; step < steps; step += 1) {
      const blend = (step + 0.5) / steps;
      samples.push({
        point: { x: a.x + (b.x - a.x) * blend, y: a.y + (b.y - a.y) * blend },
        heading,
      });
    }
  }

  return samples;
}

/**
 * The static 3D world: terrain, water, works, buildings, trees, fort, sky and
 * lights. Armies and effects are layered on top by their own modules.
 */
export class BattlefieldWorld {
  readonly group = new THREE.Group();
  readonly terrainModel: TerrainModel;
  readonly batteries: BatteryDef[] = [];
  readonly worksPaths: WorldPoint[][] = [];

  readonly sky = new Sky3D();

  private meadow: Meadow;
  private nearGround!: NearGround;
  private houseDaylight = { value: 1 };
  private sun: THREE.DirectionalLight;
  private hemisphere: THREE.HemisphereLight;
  private entryLight: THREE.PointLight;
  private townLight: THREE.PointLight;
  private disposables: Array<{ dispose(): void }> = [];

  constructor(bundle: ScenarioDataBundle, private scene: THREE.Scene, private assets: FieldAssets) {
    this.terrainModel = new TerrainModel(bundle);

    const roads: PaintablePath[] = [];
    let townRing: WorldPoint[] | null = null;
    const buildingsAnchors: Array<{ point: WorldPoint; barn: boolean }> = [];
    let fortPoint: WorldPoint | null = null;

    for (const feature of bundle.mapLayerPack.features) {
      const props = feature.properties;

      if (feature.geometry.type === "LineString") {
        const points = feature.geometry.coordinates.map(([lng, lat]) =>
          this.terrainModel.projection.toWorld(lat, lng),
        );

        if (props.category === "works") {
          this.worksPaths.push(points);
        } else if (props.category !== "river") {
          roads.push({ points, styleKey: props.styleKey, category: props.category });
        }
        continue;
      }

      if (feature.geometry.type === "Polygon" && props.styleKey === "town-core") {
        townRing = feature.geometry.coordinates[0].map(([lng, lat]) =>
          this.terrainModel.projection.toWorld(lat, lng),
        );
        continue;
      }

      if (feature.geometry.type === "Point") {
        const [lng, lat] = feature.geometry.coordinates;
        const world = this.terrainModel.projection.toWorld(lat, lng);

        if (props.styleKey === "battery") {
          const guns = typeof (props as unknown as { guns?: unknown }).guns === "number"
            ? (props as unknown as { guns: number }).guns
            : 3;
          this.batteries.push({
            point: world,
            guns,
            side: props.id === "layer-battery-conf" ? "Confederate" : "Union",
          });
        } else if (props.styleKey === "fort") {
          fortPoint = world;
        } else if (props.category === "landmark") {
          buildingsAnchors.push({ point: world, barn: props.id === "layer-cotton-gin" });
        }
      }
    }

    this.buildTerrain(roads, townRing);
    this.buildWater();
    this.buildWorks();
    this.buildBuildings(buildingsAnchors, townRing);
    // Reuse the road margins for both woodland placement and grass clipping.
    const segments = roads.flatMap(({ points }) => points.slice(1).map((b, i) => {
      const a = points[i], dx = b.x - a.x, dz = b.y - a.y;
      return { x: a.x, z: a.y, dx, dz, length2: Math.max(1, dx * dx + dz * dz) };
    }));
    const yard = this.terrainModel.projection.toWorld(35.9224, -86.8597);
    const isOpen = (x: number, z: number) => {
      if (x > yard.x && x < yard.x + 33 && Math.abs(z - yard.y) < 1.18) return false;
      if (Math.abs(x - yard.x) < 3.7 && Math.abs(z - yard.y) < 8.35) return false;
      for (const p of segments) {
        const u = x - p.x, v = z - p.z;
        const t = THREE.MathUtils.clamp((u * p.dx + v * p.dz) / p.length2, 0, 1);
        if ((u - t * p.dx) ** 2 + (v - t * p.dz) ** 2 < 5.5 ** 2) return false;
      }
      return true;
    };
    this.buildTrees(isOpen, roads);
    this.buildFences(roads);
    if (this.assets.models.Carter) this.buildCarterYard();
    this.meadow = this.track(new Meadow(this.terrainModel, isOpen, this.assets.stubble));
    this.group.add(this.meadow.mesh);
    if (fortPoint) {
      this.buildFort(fortPoint);
    }

    this.hemisphere = new THREE.HemisphereLight(0xcfd8e8, 0x928674, 0.9);
    this.scene.add(this.hemisphere);

    this.sun = new THREE.DirectionalLight(0xfff2dc, 1.6);
    this.sun.position.set(-1200, 1800, 900);
    this.sun.castShadow = true;
    const shadow = this.track(this.sun.shadow);
    const resolution = window.innerWidth < 760 ? 1024 : 2048;
    shadow.mapSize.set(resolution, resolution);
    Object.assign(shadow.camera, { left: -49, right: 49, top: 49, bottom: -49, near: 5, far: 550 });
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -0.00006;
    shadow.normalBias = 0.023;
    this.scene.add(this.sun, this.sun.target);

    // Lanterns at the Carter House and in town, for the night fight.
    const carter = this.terrainModel.projection.toWorld(35.9224, -86.8597);
    const town = this.terrainModel.projection.toWorld(35.9264, -86.868);
    // Keep the warm pool by the entrance. A source above the roof
    // would light the shingles instead of revealing the steps at dusk.
    const entryLight = new THREE.PointLight(0xffbb75, 0, 24, 1.85);
    entryLight.position.set(carter.x + 5.52, this.groundHeight(carter.x, carter.y) + 2.62, carter.y - 1.04);
    const townLight = new THREE.PointLight(0xffb45e, 0, 420, 1.6);
    townLight.position.set(town.x, this.groundHeight(town.x, town.y) + 8, town.y);
    this.entryLight = entryLight;
    this.townLight = townLight;
    this.scene.add(entryLight, townLight);

    this.scene.add(this.group);
    this.scene.add(this.sky.mesh);
    this.scene.fog = new THREE.FogExp2(0xd7cdb4, 0.00016);
  }

  groundHeight(x: number, y: number): number {
    return this.terrainModel.elevation(x, y);
  }

  private track<T extends { dispose(): void }>(resource: T): T {
    this.disposables.push(resource);
    return resource;
  }

  private buildTerrain(roads: PaintablePath[], townRing: WorldPoint[] | null) {
    const { widthM, heightM } = this.terrainModel.projection;
    const padded = 1.5;
    const width = widthM * padded;
    const depth = heightM * padded;

    const geometry = this.track(
      new THREE.PlaneGeometry(width, depth, TERRAIN_SEGMENTS_X, TERRAIN_SEGMENTS_Y),
    );
    geometry.rotateX(-Math.PI / 2);

    const yard = this.terrainModel.projection.toWorld(35.9224, -86.8597);
    const positions = geometry.attributes.position;
    for (let index = 0; index < positions.count; index++) {
      positions.setY(index, this.terrainModel.elevation(positions.getX(index), positions.getZ(index)));
    }
    geometry.computeVertexNormals();

    const texture = this.track(this.paintGroundTexture(width, depth, roads, townRing));
    const material = this.track(
      soilMaterial(texture, this.track(groundDetail()), yard),
    );

    const mesh = new THREE.Mesh(geometry, material);
    this.nearGround = this.track(new NearGround(this.terrainModel, geometry, material));
    this.group.add(this.nearGround.mesh);
    mesh.name = "terrain";
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private paintGroundTexture(
    width: number,
    depth: number,
    roads: PaintablePath[],
    townRing: WorldPoint[] | null,
  ): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 3072;
    canvas.height = Math.round((canvas.width * depth) / width);
    const ctx = canvas.getContext("2d");
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;

    if (!ctx) {
      return texture;
    }

    const toU = (x: number) => ((x + width / 2) / width) * canvas.width;
    const toV = (y: number) => ((y + depth / 2) / depth) * canvas.height;
    const metersToPx = canvas.width / width;

    // Late-November farmland: browns, stubble-tan, dull green pasture.
    ctx.fillStyle = "#958457";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const rng = createRng(0x3d1864);
    const palette = ["#98814c", "#b1935a", "#767944", "#b9a065", "#757445", "#846948"];
    // Adjoining harvested parcels with individual widths and parallel furrows.
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(-0.126);
    for (let y = -canvas.height; y < canvas.height; ) {
      const h = randBetween(rng, 34, 114);
      for (let x = -canvas.width; x < canvas.width; ) {
        const w = randBetween(rng, 62, 172);
        ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
        ctx.globalAlpha = randBetween(rng, 0.32, 0.84);
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 0.105;
        ctx.fillStyle = "#403720";
        ctx.fillRect(x, y, w, 1.1);
        ctx.fillRect(x, y, 1, h);
        if (rng() < 0.55) {
          for (let row = 1; row < w; row += 1.8) ctx.fillRect(x + row, y, 0.54, h);
        }
        x += w;
      }
      y += h;
    }
    ctx.restore();
    // The valley is a continuous strip with a feathered edge.
    {
      const feature = this.terrainModel.riverPath;
      ctx.beginPath();
      feature.forEach(({ x, y }, i) => i ? ctx.lineTo(toU(x), toV(y)) : ctx.moveTo(toU(x), toV(y)));
      ctx.strokeStyle = "#414324";
      ctx.lineJoin = "round";
      for (const width of [330, 260, 190, 130]) {
        ctx.globalAlpha = 0.18;
        ctx.lineWidth = width * metersToPx;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Roads and rail.
    for (const road of roads) {
      ctx.strokeStyle = road.styleKey === "railroad" ? "#4a4238" : "#b7a578";
      ctx.lineWidth = Math.max(2.2, (road.styleKey === "road-primary" ? 11 : 8) * metersToPx);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      road.points.forEach((point, index) => {
        if (index === 0) {
          ctx.moveTo(toU(point.x), toV(point.y));
        } else {
          ctx.lineTo(toU(point.x), toV(point.y));
        }
      });
      ctx.stroke();
    }

    // Town footprint.
    if (townRing) {
      ctx.fillStyle = "#8a7a5f";
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      townRing.forEach((point, index) => {
        if (index === 0) {
          ctx.moveTo(toU(point.x), toV(point.y));
        } else {
          ctx.lineTo(toU(point.x), toV(point.y));
        }
      });
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Scarred earth along the works.
    for (const path of this.worksPaths) {
      ctx.strokeStyle = "#5d4b33";
      ctx.lineWidth = Math.max(3, 16 * metersToPx);
      ctx.beginPath();
      path.forEach((point, index) => {
        if (index === 0) {
          ctx.moveTo(toU(point.x), toV(point.y));
        } else {
          ctx.lineTo(toU(point.x), toV(point.y));
        }
      });
      ctx.stroke();
    }

    const house = this.terrainModel.projection.toWorld(35.9224, -86.8597);
    ctx.strokeStyle = "#a58b63";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(toU(house.x + 4), toV(house.y));
    ctx.lineTo(toU(house.x + 32), toV(house.y));
    ctx.stroke();
    texture.needsUpdate = true;
    return texture;
  }

  private buildWater() {
    const { widthM, heightM } = this.terrainModel.projection;
    const geometry = this.track(new THREE.PlaneGeometry(widthM * 1.4, heightM * 1.4, 112, 56));
    geometry.rotateX(-Math.PI / 2);
    const material = this.track(
      new THREE.MeshLambertMaterial({ color: 0x40566b, transparent: true, opacity: 0.94 }),
    );
    // Static, world-space ripples. Reflect the sky most at grazing angles.
    // No reflection pass, extra texture request or time-driven motion.
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = "varying vec3 riverPoint;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n riverPoint = (modelMatrix * vec4(position,1.)).xyz;",
      );
      shader.fragmentShader = `varying vec3 riverPoint;
        float billow(vec2 p) {
          vec2 cell = floor(p);
          vec2 f = smoothstep(0., 1., fract(p));
          vec4 h = fract(sin(dot(cell, vec2(37.1,91.3)) + vec4(0.,37.1,91.3,128.4))*6745.19);
          return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y)-.5;
        }
        ` + shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `vec3 ray = cameraPosition - riverPoint;
         vec2 p = riverPoint.xz;
         vec2 q = mat2(.8,-.6,.6,.8)*p;
         float drift = billow(p*.084) + .45*billow(p*.31);
         float wave = billow(q*vec2(.24,1.8)+drift) + .6*billow(q*vec2(.66,3.4));
         wave *= 1. - smoothstep(100.,420.,length(ray));
         float reflection = pow(clamp(1. - normalize(ray).y + wave*.08 + drift*.06,0.,1.),3.);
         #ifdef USE_FOG
           outgoingLight = mix(outgoingLight, fogColor*.61, reflection*.68);
         #endif
         outgoingLight *= 1. + .13*wave + .045*drift;
         #include <opaque_fragment>`,
      );
    };
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = TerrainModel.WATER_LEVEL;
    mesh.name = "water";
    this.group.add(mesh);
  }

  private buildWorks() {
    // The approximate interior trace in the map data runs through the
    // house footprint. Leave a gap at the building, retaining the map path.
    const house = this.terrainModel.projection.toWorld(35.9224, -86.8597);
    const samples = this.worksPaths.flatMap((path) => samplePolyline(path, 13))
      .filter(({ point }) => Math.abs(point.x - house.x) > 19 || Math.abs(point.y - house.y) > 12);
    if (samples.length === 0) {
      return;
    }

    const parapet = this.track(new THREE.BoxGeometry(14.5, 2.4, 5.2));
    const material = this.track(new THREE.MeshLambertMaterial({ color: 0x50412c }));
    const instanced = this.track(new THREE.InstancedMesh(parapet, material, samples.length));

    const headlog = this.track(new THREE.BoxGeometry(14.5, 0.5, 0.7));
    const headlogMaterial = this.track(new THREE.MeshLambertMaterial({ color: 0x33281a }));
    const headlogs = this.track(new THREE.InstancedMesh(headlog, headlogMaterial, samples.length));

    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const axisY = new THREE.Vector3(0, 1, 0);

    samples.forEach((sample, index) => {
      const ground = this.terrainModel.elevation(sample.point.x, sample.point.y);
      quaternion.setFromAxisAngle(axisY, -sample.heading);

      matrix.compose(
        new THREE.Vector3(sample.point.x, ground + 1.1, sample.point.y),
        quaternion,
        new THREE.Vector3(1, 1, 1),
      );
      instanced.setMatrixAt(index, matrix);

      matrix.compose(
        new THREE.Vector3(sample.point.x, ground + 2.55, sample.point.y),
        quaternion,
        new THREE.Vector3(1, 1, 1),
      );
      headlogs.setMatrixAt(index, matrix);
    });

    instanced.name = "works";
    instanced.castShadow = instanced.receiveShadow = headlogs.castShadow = true;
    this.group.add(instanced);
    this.group.add(headlogs);
  }

  private buildBuildings(
    anchors: Array<{ point: WorldPoint; barn: boolean }>,
    townRing: WorldPoint[] | null,
  ) {
    const base = this.track(new THREE.BoxGeometry(11, 5, 8));
    base.translate(0, 2.5, 0);
    const roof = this.track(new THREE.CylinderGeometry(4.6, 4.6, 11.6, 3, 1));
    roof.rotateZ(Math.PI / 2);
    roof.rotateX(Math.PI);
    roof.scale(1, 0.62, 1);
    roof.translate(0, 6.4, 0);
    const house = this.track(mergeGeometries([base, roof]));

    const positions: Array<{ x: number; y: number; scale: number; rotation: number; barn: boolean }> = [];

    for (const anchor of anchors) {
      if (!anchor.barn && this.assets.models.Carter) {
        const { x, y } = anchor.point;
        const landmark = new THREE.Mesh(this.assets.models.Carter, this.track(carterMaterial(this.houseDaylight)));
        landmark.name = "Carter House";
        landmark.castShadow = landmark.receiveShadow = true;
        landmark.rotation.y = Math.PI / 2;
        landmark.position.set(x, this.groundHeight(x, y), y);
        this.group.add(landmark);
        continue;
      }
      positions.push({ x: anchor.point.x, y: anchor.point.y, scale: 1.1, rotation: 1.54, barn: anchor.barn });
    }

    if (townRing) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const point of townRing) {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }

      const rng = createRng(0x7041);
      for (let row = 0; row < 5; row += 1) {
        for (let col = 0; col < 8; col += 1) {
          if (rng() < 0.2) {
            continue;
          }
          positions.push({
            x: minX + ((col + 0.5) / 8) * (maxX - minX) + randBetween(rng, -10, 10),
            y: minY + ((row + 0.5) / 5) * (maxY - minY) + randBetween(rng, -8, 8),
            barn: rng() < 0.21,
            scale: randBetween(rng, 0.75, 1.2),
            rotation: rng() < 0.5 ? 0 : Math.PI / 2,
          });
        }
      }
    }

    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    const rng = createRng(0x9b);
    for (const kind of ["House", "Barn"] as const) {
      const geometry = this.assets.models[kind] ?? house;
      const material = this.track(new THREE.MeshLambertMaterial({
        vertexColors: geometry.hasAttribute("color"),
      }));
      const places = positions.filter((p) => p.barn === (kind === "Barn"));
      const mesh = this.track(new THREE.InstancedMesh(geometry, material, places.length));
      places.forEach((slot, i) => {
        matrix.makeRotationY(slot.rotation).scale(new THREE.Vector3().setScalar(slot.scale));
        matrix.setPosition(slot.x, this.groundHeight(slot.x, slot.y), slot.y);
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color.setScalar(0.78 + rng() * 0.35));
      });
      mesh.name = kind;
      mesh.receiveShadow = mesh.castShadow = true;
      this.group.add(mesh);
    }
  }

  private buildCarterYard() {
    const { Orchard, StoneWall } = this.assets.models;
    const center = this.terrainModel.projection.toWorld(35.9224, -86.8597);

    // The map supplies the house position. These small yard features are
    // interpretive, in metres east and south of the house, not survey points.
    const place = (name: string, geometry: THREE.BufferGeometry, slots: number[][]) => {
      const material = this.track(new THREE.MeshLambertMaterial({
        vertexColors: true, side: name === "yard-trees" ? THREE.DoubleSide : THREE.FrontSide,
      }));
      if (name === "yard-trees") {
        material.onBeforeCompile = (shader) => {
          shader.vertexShader = "varying vec3 bark;\n" + shader.vertexShader.replace(
            "#include <begin_vertex>", "#include <begin_vertex>\n bark = position;",
          );
          shader.fragmentShader = "varying vec3 bark;\n" + shader.fragmentShader.replace(
            "#include <color_fragment>",
            `#include <color_fragment>
             float ridge = 101.0 * (bark.x+bark.z) + sin(4.3*bark.y+5.2*bark.x);
             float grain = sin(ridge + 2.17*sin(ridge*.41 + bark.y));
             float shade = smoothstep(.03,.54,bark.y);
             diffuseColor.rgb *= (.51 + shade) * (1.0 + .19*grain);
             diffuseColor.rgb *= 1. + .28*smoothstep(3.,6.,bark.y);`,
          );
        };
      }
      const mesh = this.track(new THREE.InstancedMesh(geometry, material, slots.length));
      const m = new THREE.Matrix4(), size = new THREE.Vector3(), tint = new THREE.Color();
      slots.forEach(([east, south, yaw, height, width], index) => {
        const x = center.x + east, z = center.y + south;
        m.makeRotationY(yaw).scale(size.set(width, height, width));
        m.setPosition(x, this.groundHeight(x, z), z);
        mesh.setMatrixAt(index, m);
        mesh.setColorAt(index, tint.setScalar(0.88 + ((index * 17) % 11) * 0.034));
      });
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    };

    if (Orchard) {
      // Model the nearest trees in the round so the trunks and twigs
      // still have depth as the visitor orbits the house.
      place("yard-trees", Orchard, [
        [9, 11.8, 4.3, 1.51, 1.07], [11, -7.1, 2.94, 1.01, 0.99],
        [-6, -13, 5.25, 1.36, 1.36], [-14, 10.8, 2.24, 1.09, 1.01],
      ]);
      const leaves = new THREE.Mesh(
        this.track(fallenLeaves(this.terrainModel, center.x, center.y)),
        this.track(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })),
      );
      leaves.name = "yard-leaves";
      leaves.position.set(center.x, 0, center.y);
      leaves.receiveShadow = true;
      this.group.add(leaves);
    }
    if (StoneWall) {
      const wall: number[][] = [];
      // Clear opening at the footpath, short of the road edge.
      for (let i = 0; i < 5; i++) {
        for (const sign of [-1, 1]) {
          wall.push([21.6, sign * (3.48 + 3.6 * i), Math.PI * 0.5 * sign, 0.95 + i % 2 * 0.08, 1]);
        }
      }
      place("yard-wall", StoneWall, wall);
    }
  }

  private buildFences(roads: PaintablePath[]) {
    const yard = this.terrainModel.projection.toWorld(35.9224, -86.8597);
    const geometry = this.assets.models.Fence;
    if (!geometry) return;
    const slots: THREE.Matrix4[] = [];
    for (const road of roads) {
      if (road.styleKey !== "road-primary") continue;
      for (const sign of [-1, 1]) {
        const samples = samplePolyline(road.points, 3.84);
        samples.forEach(({ point, heading }, i) => {
          if ((i + 13 * sign + 57) % 48 < 6) return;
          const x = point.x - Math.sin(heading) * sign * 7.4;
          const z = point.y + Math.cos(heading) * sign * 7.4;
          if (this.assets.models.StoneWall && this.assets.models.Carter &&
              Math.abs(x - yard.x - 22) < 4 && Math.abs(z - yard.y) < 22) return;
          const elevation = this.groundHeight(x, z);
          if (elevation < TerrainModel.WATER_LEVEL + 1) return;
          const slope = this.groundHeight(x + Math.cos(heading), z + Math.sin(heading)) - elevation;
          const pose = new THREE.Matrix4().makeRotationY(-heading);
          pose.elements[1] = slope;
          slots.push(pose.setPosition(x, elevation, z));
        });
      }
    }
    const material = this.track(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const mesh = this.track(new THREE.InstancedMesh(geometry, material, slots.length));
    mesh.name = "rail-fencing";
    mesh.castShadow = mesh.receiveShadow = true;
    slots.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    this.group.add(mesh);
  }

  private buildTrees(isOpen: (x: number, z: number) => boolean, roads: PaintablePath[]) {
    const { projection, riverPath } = this.terrainModel;
    const rng = createRng(0x7ee5);
    const slots: { x: number; z: number; h: number }[] = [];
    const plant = (x: number, z: number) => {
      if (!isOpen(x, z)) return;
      const h = this.groundHeight(x, z);
      if (h < TerrainModel.WATER_LEVEL + 0.7) return;
      slots.push({ x, z, h });
    };
    // Broken belts of timber along both banks, with widely spaced copses
    // elsewhere. Keep the middle of the assault plain open.
    for (const { point, heading } of samplePolyline(riverPath, 7)) {
      for (const sign of [1, -1]) {
        const d = sign * randBetween(rng, 58, 147);
        plant(point.x - d * Math.sin(heading), point.y + d * Math.cos(heading));
      }
    }
    const carter = projection.toWorld(35.9224, -86.8597);
    for (let i = 0; i < 282; i++) {
      const x = randBetween(rng, -0.64, 0.64) * projection.widthM;
      const z = randBetween(rng, -0.64, 0.64) * projection.heightM;
      if (Math.abs(x - carter.x) < 630 && Math.abs(z - carter.y) < 1270) continue;
      for (let k = 0; k < 16; k++) {
        plant(x + randBetween(rng, -68, 68), z + randBetween(rng, -56, 56));
      }
    }
    for (const [x, z] of [[-20, -18], [15, -24], [-60, 27], [62, 16], [75, -60]]) {
      plant(carter.x + x, carter.y + z);
    }
    // Small orchard to the south and broken clusters behind the farm.
    // Gap along the road and open ground in front of the house.
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 6; col++) {
        plant(carter.x - 31 + col * 8 + rng() * 2, carter.y + 31 + row * 9 + rng() * 2);
      }
    }
    for (let i = 0; i < 46; i++) {
      const x = randBetween(rng, -94, -25), z = randBetween(rng, -88, 25);
      if (z < -24 || x < -49) plant(carter.x + x, carter.y + z);
    }
    for (let i = 0; i < 14; i++) {
      plant(carter.x + randBetween(rng, -18, 11), carter.y - randBetween(rng, 26, 52));
    }
    // Broken roadside shade and hedgerows. Leave space at the house,
    // the mapped works and the road surface. These are landscape details,
    // not surveyed trees. Use an independent seed to keep the yard stable.
    const hedges = createRng(186411);
    for (const road of roads) {
      if (road.styleKey !== "road-primary") continue;
      for (const { point, heading } of samplePolyline(road.points, 51)) {
        if (Math.hypot(point.x - carter.x, point.y - carter.y) < 151 || hedges() < .42) continue;
        const side = hedges() > .5 ? 1 : -1;
        const size = 2 + Math.floor(hedges() * 5);
        for (let n = 0; n < size; n++) {
          const d = side * (12 + 12 * hedges());
          const f = 7 * n + 4 * hedges();
          plant(point.x - d*Math.sin(heading) + f*Math.cos(heading),
            point.y + d*Math.cos(heading) + f*Math.sin(heading));
        }
      }
    }
    // Small stands along the model's central bend break up the bank.
    const riverTrees = createRng(1899);
    const bend = projection.toWorld(35.9291, -86.8615);
    for (const { point, heading } of samplePolyline(riverPath, 4)) {
      if (Math.hypot(point.x - bend.x, point.y - bend.y) > 650) continue;
      for (const side of [1, -1]) {
        if (riverTrees() < .22) continue;
        const d = side * (60 + riverTrees() * 17);
        plant(point.x - d * Math.sin(heading), point.y + d * Math.cos(heading));
      }
    }
    // Two crossed, alpha-cut Blender tree portraits retain fine branch
    // silhouettes and cast real shadows without sorting thousands of planes.
    const a = this.track(new THREE.PlaneGeometry(16.4, 16.4));
    a.translate(0, 7.83, 0);
    const b = this.track(a.clone().rotateY(Math.PI * 0.5));
    const tree = this.track(mergeGeometries([a, b]));
    const matrix = new THREE.Matrix4(), size = new THREE.Vector3(), tint = new THREE.Color();
    const maps = this.assets.trees;
    maps.forEach((map, k) => {
      const material = this.track(new THREE.MeshLambertMaterial({
        map, alphaTest: 0.29, side: THREE.DoubleSide, alphaToCoverage: true,
      }));
      // A little distance haze separates the far orchard from the
      // foreground branches. Blend out as the viewer leaves the yard.
      material.onBeforeCompile = (shader) => {
        shader.uniforms.grove = { value: new THREE.Vector2(carter.x, carter.y) };
        shader.fragmentShader = "uniform vec2 grove;\n" + shader.fragmentShader.replace(
          "#include <fog_fragment>",
          `#include <fog_fragment>
           #ifdef USE_FOG
             float nearFarm = 1. - smoothstep(30.,125.,distance(cameraPosition.xz,grove));
             float air = .285*smoothstep(11.,96.,vFogDepth)*nearFarm;
             gl_FragColor.rgb = mix(gl_FragColor.rgb,fogColor,air);
           #endif`,
        );
      };
      const count = Math.ceil((slots.length - k) / maps.length);
      const mesh = this.track(new THREE.InstancedMesh(tree, material, count));
      for (let i = 0; i < count; i++) {
        const { x, z, h } = slots[i * maps.length + k];
        size.setScalar(randBetween(rng, 0.67, 1.47));
        size.y *= randBetween(rng, 0.82, 1.21);
        matrix.makeRotationY(rng() * Math.PI).scale(size).setPosition(x, h, z);
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, tint.setRGB(1.14, 1.02, 0.91).multiplyScalar(0.72 + rng() * 0.64));
      }
      mesh.castShadow = true;
      mesh.name = "river-timber";
      this.group.add(mesh);
    });
  }

  private buildFort(point: WorldPoint) {
    // A simple bastioned trace for Fort Granger on its bluff.
    const wallSamples: Array<{ point: WorldPoint; heading: number }> = [];
    const spikes = 5;
    const outer = 95;
    const inner = 62;
    const ring: WorldPoint[] = [];

    for (let step = 0; step <= spikes * 2; step += 1) {
      const theta = (step / (spikes * 2)) * Math.PI * 2;
      const radius = step % 2 === 0 ? outer : inner;
      ring.push({
        x: point.x + Math.cos(theta) * radius,
        y: point.y + Math.sin(theta) * radius * 0.8,
      });
    }
    wallSamples.push(...samplePolyline(ring, 12));

    const wall = this.track(new THREE.BoxGeometry(13, 3.2, 4.4));
    const material = this.track(new THREE.MeshLambertMaterial({ color: 0x54462f }));
    const instanced = this.track(new THREE.InstancedMesh(wall, material, wallSamples.length));
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const axisY = new THREE.Vector3(0, 1, 0);

    wallSamples.forEach((sample, index) => {
      quaternion.setFromAxisAngle(axisY, -sample.heading);
      matrix.compose(
        new THREE.Vector3(
          sample.point.x,
          this.terrainModel.elevation(sample.point.x, sample.point.y) + 1.5,
          sample.point.y,
        ),
        quaternion,
        new THREE.Vector3(1, 1, 1),
      );
      instanced.setMatrixAt(index, matrix);
    });

    instanced.name = "fort";
    this.group.add(instanced);
  }

  /** Drive sky, fog, sun, and lanterns from the battle clock. */
  updateLighting(
    timeMs: number,
    deltaMs: number,
    cameraPosition: THREE.Vector3,
    reducedMotion: boolean,
  ) {
    this.sky.update(timeMs, deltaMs, cameraPosition, reducedMotion);
    this.nearGround.update(cameraPosition);
    this.meadow.update(cameraPosition, reducedMotion ? 0 : deltaMs);
    const { night, golden, sunDirection, horizonColor, zenithColor, sunColor } = this.sky.state;

    // The dome covers the frame, but keep the clear color in step so a
    // dropped frame or a context blip never flashes a mismatched sky.
    this.scene.background = horizonColor;

    const fog = this.scene.fog as THREE.FogExp2 | null;
    if (fog) {
      const near = 1 - THREE.MathUtils.smoothstep(
        cameraPosition.y - this.groundHeight(cameraPosition.x, cameraPosition.z), 5, 39,
      );
      fog.color.copy(horizonColor).lerp(FOG_HAZE, (0.29 + near * .14) * (1 - night));
      fog.density = 0.00047 + golden * 0.00017 + night * 0.00012 + near * .0021;
    }

    // Sunlight comes from the sky's own sun, so shadows and highlights agree
    // with the disk the viewer can see.
    // Snap the local shadow volume to keep texels steady while orbiting.
    const target = this.sun.target.position;
    target.set(Math.round(cameraPosition.x), 0, Math.round(cameraPosition.z));
    target.y = this.groundHeight(target.x, target.z);
    this.sun.position.copy(sunDirection);
    this.sun.position.y = Math.max(0.095, sunDirection.y);
    this.sun.position.normalize().multiplyScalar(275).add(target);
    this.sun.intensity = (3.5 + golden * 1.9) * THREE.MathUtils.smoothstep(sunDirection.y, -0.045, 0.054);
    this.sun.castShadow = this.sun.intensity > 0 && cameraPosition.y - target.y < 125;
    this.sun.color.copy(sunColor);

    // Ambient light picks up the sky above and the ground below it.
    this.hemisphere.intensity = THREE.MathUtils.lerp(2.38, 0.43, night);
    this.hemisphere.color.copy(zenithColor).lerp(OPEN_SKY, .82).lerp(NIGHT_FILL, night);

    this.houseDaylight.value = 1 - night;
    this.entryLight.intensity = night * 12;
    this.townLight.intensity = night * 120;
  }

  dispose() {
    for (const resource of this.disposables) {
      resource.dispose();
    }
    this.disposables.length = 0;
    this.sky.dispose();
  }
}
