// @vitest-environment node
import { readFileSync } from "node:fs";
import { Vector3, type InstancedMesh } from "three";

import { Armies3D } from "@/features/battlefield/three/armies3d";
import { parseModels } from "@/features/battlefield/three/fieldAssets";
import { TerrainModel } from "@/features/battlefield/three/heightfield";
import { buildFranklinBundle } from "@/test-utils/franklinFixture";

describe("Blender field kit", () => {
  it("loads the exported meshes, preserves selection and transfers figures between detail levels", async () => {
    const bytes = new Uint8Array(readFileSync("public/field/franklin.glb"));
    const models = await parseModels(bytes.buffer);
    expect(Object.keys(models).sort()).toEqual([
      "Barn", "Carter", "Federal", "FederalRider", "Fence", "House", "Orchard", "StoneWall", "Volunteer", "VolunteerRider",
    ]);
    for (const [name, geometry] of Object.entries(models)) {
      expect(geometry.attributes.color.count).toBe(geometry.attributes.position.count);
      expect(geometry.attributes.normal.count).toBe(geometry.attributes.position.count);
      geometry.computeBoundingBox();
      expect(geometry.boundingBox!.min.y).toBeLessThan(0.1);
      expect(geometry.boundingBox!.max.y).toBeGreaterThan(name === "StoneWall" ? 0.5 : 1);
    }

    // A misnamed object must not silently fall through to a figure mesh.
    expect(models.Orchard!.boundingBox!.max.y).toBeGreaterThan(8);
    expect(models.StoneWall!.boundingBox!.max.y).toBeLessThan(1);
    expect(models.StoneWall!.boundingBox!.max.x).toBeCloseTo(1.8, 1);
    expect(models.Carter!.boundingBox!.max.y).toBeGreaterThan(8);
    expect(bytes.byteLength).toBeLessThan(2 * 1024 * 1024);

    const bundle = buildFranklinBundle();
    const terrain = new TerrainModel(bundle);
    const kit = { models, trees: [], dispose() {
      for (const mesh of Object.values(models)) mesh.dispose();
    } };
    const armies = new Armies3D(bundle, terrain, [], kit);
    const population = () => armies.raycastTargets.reduce(
      (total, target) => total + (target as InstancedMesh).count, 0,
    );
    const distant = new Vector3(0, 1200, 0);
    const close = armies.group.getObjectByName("infantry-Confederate-near") as InstancedMesh;
    try {
      expect(close.geometry).toBe(models.Volunteer);
      for (const hour of ["12:00", "16:00", "16:30", "17:15", "19:00", "21:00"]) {
        const time = Date.parse(`1864-11-30T${hour}:00-06:00`);
        armies.update(time, distant);
        expect(close.count).toBe(0);
        const before = population();
        const id = "conf-cleburne-division";
        const unit = armies.worldPositionOf(id)!;
        armies.update(time, new Vector3(unit.x, unit.y + 3, unit.z));
        expect(population()).toBe(before);
        expect(close.count).toBeGreaterThan(0);
        expect(Array.from({ length: close.count }, (_, i) => armies.formationAt(close, i))).toContain(id);
      }
    } finally {
      armies.dispose();
      kit.dispose();
    }
  });

  it("keeps joint labels intact and reproduces the stride after seeking and reduced motion", async () => {
    const bytes = new Uint8Array(readFileSync("public/field/franklin.glb"));
    const models = await parseModels(bytes.buffer);
    for (const name of ["Volunteer", "Federal", "VolunteerRider", "FederalRider"] as const) {
      const geo = models[name]!;
      const parts = geo.getAttribute("_part");
      expect(parts.count).toBe(geo.getAttribute("position").count);
      const ids = new Set(Array.from({ length: parts.count }, (_, i) => parts.getX(i)));
      for (const id of name.endsWith("Rider") ? [10, 11, 12, 13, 14, 16] : [1, 2, 3, 4, 7, 8]) {
        expect(ids.has(id)).toBe(true);
      }
    }

    const bundle = buildFranklinBundle();
    const terrain = new TerrainModel(bundle);
    const kit = { models, trees: [], dispose() {
      for (const geo of Object.values(models)) geo.dispose();
    } };
    const armies = new Armies3D(bundle, terrain, [], kit);
    const ms = Date.parse("1864-11-30T16:00:00-06:00");
    const id = "conf-cleburne-division";
    const close = armies.group.getObjectByName("infantry-Confederate-near") as InstancedMesh;
    const gait = models.Volunteer!.getAttribute("gait");
    const eyes = new Vector3();
    function pose(at: number, reduced = false) {
      armies.update(at, eyes, reduced);
      const unit = armies.worldPositionOf(id)!;
      eyes.set(unit.x, unit.y + 1.7, unit.z);
      armies.update(at, eyes, reduced);
      const i = Array.from({ length: close.count }, (_, k) => k)
        .find((k) => armies.formationAt(close, k) === id);
      expect(i).toBeDefined();
      return [gait.getX(i!), gait.getY(i!), gait.getZ(i!), gait.getW(i!)];
    }
    try {
      const first = pose(ms);
      expect(first[1]).toBe(1);
      expect(pose(ms, true)[1]).toBe(0);
      expect(pose(ms)).toEqual(first);
      const later = pose(ms + 7200);
      expect(later[0]).not.toBe(first[0]);
      expect(later.slice(2)).toEqual(first.slice(2));
      expect(pose(ms + 5 * 3600000)[1]).toBe(0);
      expect(pose(ms)).toEqual(first);
      expect(close.customDepthMaterial).toBeDefined();
    } finally {
      armies.dispose();
      kit.dispose();
    }
  });
});
