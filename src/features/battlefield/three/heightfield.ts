import type { WorldPoint } from "@/features/battlefield/engine/projection";
import { createProjection, type Projection } from "@/features/battlefield/engine/projection";
import type { ScenarioDataBundle } from "@/lib/battle/types";

interface HillDef {
  x: number;
  y: number;
  radiusM: number;
  heightM: number;
}

/**
 * Procedural battlefield elevation model derived from the scenario's map
 * layers (hills, the Harpeth channel, Figuers Bluff under Fort Granger).
 * World coordinates are the same meters-based frame as the 2D map: +x east,
 * +y south. Elevation is meters above the Franklin plain.
 */
export class TerrainModel {
  readonly projection: Projection;
  private hills: HillDef[] = [];
  private riverPoints: WorldPoint[] = [];
  private riverBounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

  constructor(bundle: ScenarioDataBundle) {
    this.projection = createProjection(bundle.manifest.bounds);

    for (const feature of bundle.mapLayerPack.features) {
      const props = feature.properties;

      if (feature.geometry.type === "Point") {
        const [lng, lat] = feature.geometry.coordinates;
        const world = this.projection.toWorld(lat, lng);
        const radiusM = typeof (props as unknown as { radiusM?: unknown }).radiusM === "number"
          ? (props as unknown as { radiusM: number }).radiusM
          : 120;

        if (props.styleKey === "hill") {
          // Winstead & Breezy rise ~30 m over the plain; smaller knobs less.
          this.hills.push({
            x: world.x,
            y: world.y,
            radiusM,
            heightM: Math.min(34, 8 + radiusM * 0.062),
          });
        } else if (props.styleKey === "fort") {
          // Figuers Bluff: the height Fort Granger's guns fired from.
          this.hills.push({ x: world.x, y: world.y, radiusM: 300, heightM: 14 });
        }
      }

      if (feature.geometry.type === "LineString" && props.category === "river") {
        for (const [lng, lat] of feature.geometry.coordinates) {
          const point = this.projection.toWorld(lat, lng);
          this.riverPoints.push(point);
          this.riverBounds.minX = Math.min(this.riverBounds.minX, point.x);
          this.riverBounds.minY = Math.min(this.riverBounds.minY, point.y);
          this.riverBounds.maxX = Math.max(this.riverBounds.maxX, point.x);
          this.riverBounds.maxY = Math.max(this.riverBounds.maxY, point.y);
        }
      }
    }
  }

  get riverPath(): readonly WorldPoint[] {
    return this.riverPoints;
  }

  /** Distance in meters from the river centerline (Infinity when no river). */
  riverDistance(x: number, y: number): number {
    if (this.riverPoints.length < 2) {
      return Infinity;
    }

    // Cheap reject: far outside the river's bounding box, the exact distance
    // never matters to the terrain (the valley term is clamped at 600 m).
    const bounds = this.riverBounds;
    const outside = Math.max(
      bounds.minX - x,
      x - bounds.maxX,
      bounds.minY - y,
      y - bounds.maxY,
    );
    if (outside > 700) {
      return outside;
    }

    let best = Infinity;

    for (let index = 0; index < this.riverPoints.length - 1; index += 1) {
      const a = this.riverPoints[index];
      const b = this.riverPoints[index + 1];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const lengthSq = abx * abx + aby * aby;
      const t = lengthSq === 0
        ? 0
        : Math.min(1, Math.max(0, ((x - a.x) * abx + (y - a.y) * aby) / lengthSq));
      const px = a.x + abx * t;
      const py = a.y + aby * t;
      best = Math.min(best, Math.hypot(x - px, y - py));
    }

    return best;
  }

  /** Elevation in meters at a world position. */
  elevation(x: number, y: number): number {
    let height = 0;

    // Hills: smooth gaussian rises.
    for (const hill of this.hills) {
      const distance = Math.hypot(x - hill.x, y - hill.y);
      const sigma = hill.radiusM * 0.62;
      height += hill.heightM * Math.exp(-(distance * distance) / (2 * sigma * sigma));
    }

    // Gentle rolling fields (deterministic, no RNG needed).
    height += 1.1 * Math.sin(x / 310 + 1.7) * Math.sin(y / 270 + 0.6);
    height += 0.7 * Math.sin((x + y) / 190 + 3.1);

    // The plain eases down toward the river, then the channel cuts in.
    const riverDist = this.riverDistance(x, y);
    if (Number.isFinite(riverDist)) {
      const valley = Math.max(0, 1 - riverDist / 600);
      height -= 3.2 * valley * valley;

      if (riverDist < 90) {
        const bank = 1 - riverDist / 90;
        const eased = bank * bank * (3 - 2 * bank);
        height -= 7.5 * eased;
      }
    }

    // A wooded horizon beyond the bounds of the reconstruction. Only
    // the outer apron is displaced. All scenario elevations stay unchanged.
    const edge = Math.max(Math.abs(x) / this.projection.widthM, Math.abs(y) / this.projection.heightM);
    const t = Math.min(1, Math.max(0, (edge - 0.5) * 4));
    height += t * t * (3 - 2 * t) * (97 + 35 * Math.sin(x / 261 + y / 307)
      + 17 * Math.cos(x / 111 - y / 117) + 8 * Math.sin((x + y) / 44));
    return height;
  }

  /** Water surface height for the Harpeth. */
  static readonly WATER_LEVEL = -5.1;
}
