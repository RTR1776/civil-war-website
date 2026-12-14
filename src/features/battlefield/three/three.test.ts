import { TerrainModel } from "@/features/battlefield/three/heightfield";
import {
  cavalryBlock,
  figureCount,
  infantryLine,
  offsetToWorld,
} from "@/features/battlefield/three/troopLayout";
import { frameVantage, vantagePoints } from "@/features/battlefield/three/viewpoints";
import { createProjection } from "@/features/battlefield/engine/projection";
import { buildFranklinBundle } from "@/test-utils/franklinFixture";

const bundle = buildFranklinBundle();

describe("TerrainModel", () => {
  const terrain = new TerrainModel(bundle);

  it("raises Winstead Hill well above the plain", () => {
    const winstead = terrain.projection.toWorld(35.9096, -86.862);
    const plain = terrain.projection.toWorld(35.918, -86.868);

    expect(terrain.elevation(winstead.x, winstead.y)).toBeGreaterThan(18);
    expect(Math.abs(terrain.elevation(plain.x, plain.y))).toBeLessThan(6);
  });

  it("cuts the Harpeth channel below water level", () => {
    // A point directly on the river polyline.
    const river = terrain.projection.toWorld(35.9324, -86.8542);
    expect(terrain.elevation(river.x, river.y)).toBeLessThan(TerrainModel.WATER_LEVEL);
  });

  it("keeps dry ground above water level away from the river", () => {
    const carter = terrain.projection.toWorld(35.9224, -86.8597);
    expect(terrain.elevation(carter.x, carter.y)).toBeGreaterThan(TerrainModel.WATER_LEVEL + 3);
  });

  it("measures river distance sensibly", () => {
    const river = terrain.projection.toWorld(35.9324, -86.8542);
    const carter = terrain.projection.toWorld(35.9224, -86.8597);

    expect(terrain.riverDistance(river.x, river.y)).toBeLessThan(40);
    expect(terrain.riverDistance(carter.x, carter.y)).toBeGreaterThan(400);
  });
});

describe("troop layout", () => {
  it("lays infantry out in two ranks centered on the position", () => {
    const offsets = infantryLine(40);
    expect(offsets).toHaveLength(40);

    const meanAlong = offsets.reduce((sum, offset) => sum + offset.along, 0) / offsets.length;
    expect(Math.abs(meanAlong)).toBeLessThan(3);

    const frontRank = offsets.filter((offset) => offset.advance > -2.5);
    const rearRank = offsets.filter((offset) => offset.advance <= -2.5);
    expect(frontRank.length).toBeGreaterThan(10);
    expect(rearRank.length).toBeGreaterThan(10);
  });

  it("gives cavalry a broader, deeper block", () => {
    const offsets = cavalryBlock(30);
    expect(offsets).toHaveLength(30);
    const minAdvance = Math.min(...offsets.map((offset) => offset.advance));
    expect(minAdvance).toBeLessThan(-10);
  });

  it("rotates offsets into world space by heading", () => {
    // Facing east (heading 0): "advance" is +x, "along" is +y.
    const east = offsetToWorld(100, 200, 0, { along: 10, advance: 5 });
    expect(east.x).toBeCloseTo(105);
    expect(east.y).toBeCloseTo(210);

    // Facing south (heading π/2): advance goes +y.
    const south = offsetToWorld(0, 0, Math.PI / 2, { along: 0, advance: 10 });
    expect(south.x).toBeCloseTo(0, 5);
    expect(south.y).toBeCloseTo(10, 5);
  });

  it("scales figure counts with strength and clamps", () => {
    expect(figureCount(4200, 18, 320)).toBe(233);
    expect(figureCount(100000, 18, 320)).toBe(320);
    expect(figureCount(10, 18, 320)).toBe(4);
  });
});

describe("vantage points", () => {
  it("keeps the house camera inside the wall and both front windows in frame", () => {
    const terrain = new TerrainModel(bundle);
    const views = vantagePoints(terrain.projection);
    const house = views.find((v) => v.id === "house")!;
    const yard = terrain.projection.toWorld(35.9224, -86.8597);
    for (const aspect of [16 / 9, 4 / 3, 1, 390 / 844, 320 / 800]) {
      const { x, z, zoom } = frameVantage(house, aspect);
      expect(x - yard.x).toBeLessThan(21);
      const dx = house.target.x - x, dz = house.target.z - z;
      const halfWidth = Math.tan(55 * Math.PI / 360) * aspect / zoom;
      for (const south of [-5.9, 5.9]) {
        const vx = yard.x + 3.7 - x, vz = yard.y + south - z;
        const lateral = Math.abs(vx * dz - vz * dx);
        const depth = vx * dx + vz * dz;
        expect(lateral).toBeLessThan(depth * halfWidth);
      }
      expect(frameVantage(views[0], aspect).zoom).toBe(1);
    }
  });

  it("turns both close cameras with the formation and frames riders in portrait", () => {
    const views = vantagePoints(createProjection(bundle.manifest.bounds));
    for (const id of ["ranks", "flank"]) {
      const view = views.find((v) => v.id === id)!;
      const start = frameVantage(view, 16/9, view.referenceHeading);
      const turn = frameVantage(view, 16/9, view.referenceHeading! + Math.PI/2);
      expect(turn.x).toBeCloseTo(-start.z);
      expect(turn.z).toBeCloseTo(start.x);
      expect(turn.targetX).toBeCloseTo(-start.targetZ);
      expect(turn.targetZ).toBeCloseTo(start.targetX);
      const phone = frameVantage(view, 390/844, view.referenceHeading);
      expect(phone.x).toBe(start.x);
      expect(phone.z).toBe(start.z);
      if (id === "flank") expect(phone.zoom).toBeLessThan(.6);
    }
  });

  it("places the close cameras near the figures on their movement tracks", () => {
    const views = vantagePoints(createProjection(bundle.manifest.bounds));
    for (const id of ["ranks", "flank"]) {
      const view = views.find((v) => v.id === id)!;
      expect(view.position.y).toBeLessThan(8);
      expect(Math.hypot(view.position.x, view.position.z)).toBeLessThan(40);
      expect(bundle.formations.some((unit) => unit.id === view.followFormationId)).toBe(true);
    }
  });

  it("provides the cinematic presets inside the battlefield frame", () => {
    const projection = createProjection(bundle.manifest.bounds);
    const vantages = vantagePoints(projection);

    expect(vantages.map((vantage) => vantage.id)).toEqual(
      expect.arrayContaining(["salient", "winstead", "granger", "flank", "charge"]),
    );

    for (const vantage of vantages) {
      expect(Math.abs(vantage.target.x)).toBeLessThan(projection.widthM);
      expect(Math.abs(vantage.target.z)).toBeLessThan(projection.heightM);
      const close = ["ranks", "house", "flank"].includes(vantage.id);
      expect(vantage.position.y).toBeGreaterThan(close ? 1.4 : 30);
      expect(vantage.target.y).toBeGreaterThanOrEqual(0);
    }

    expect(vantages.find((vantage) => vantage.id === "charge")?.followFormationId).toBe(
      "conf-cleburne-division",
    );
  });
});

describe("cavalry data", () => {
  const cavalryIds = ["conf-forrest-cavalry", "union-wilson-cavalry", "conf-chalmers-cavalry"];

  it("includes every cavalry command with a movement track", () => {
    for (const id of cavalryIds) {
      expect(bundle.formations.find((formation) => formation.id === id)?.arm).toBe("cavalry");
    }

    for (const keyframe of bundle.movementKeyframes) {
      const ids = keyframe.positions.map((position) => position.formationId);
      for (const id of cavalryIds) {
        expect(ids).toContain(id);
      }
    }
  });

  it("places Wilson's command in its own corps, not the Army of the Cumberland", () => {
    const wilson = bundle.formations.find((formation) => formation.id === "union-wilson-cavalry");

    // Wilson led the Cavalry Corps of the Military Division of the Mississippi;
    // Schofield's infantry corps belonged to different armies.
    expect(wilson?.army).toMatch(/Military Division of the Mississippi/);
    expect(wilson?.army).not.toMatch(/Army of the Cumberland/);
  });

  it("keeps the river crossing to Forrest's east wing and returns it by nightfall", () => {
    const forrest = bundle.formations.find((formation) => formation.id === "conf-forrest-cavalry");
    // Only Buford's and Jackson's divisions crossed; Chalmers screened the west flank.
    expect(forrest?.strengthEstimate).toBeLessThan(3000);

    const engagedAt = (iso: string) =>
      bundle.movementKeyframes
        .find((keyframe) => keyframe.timestamp === iso)
        ?.positions.find((position) => position.formationId === "conf-forrest-cavalry")?.engaged;

    // The cavalry fight peaks in the afternoon and is over before full dark.
    expect(engagedAt("1864-11-30T16:00:00-06:00")).toBe(true);
    expect(engagedAt("1864-11-30T19:00:00-06:00")).toBe(false);
  });
});
