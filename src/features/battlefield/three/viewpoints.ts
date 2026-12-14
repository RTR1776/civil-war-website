import type { Projection } from "@/features/battlefield/engine/projection";

export interface Vantage {
  id: string;
  label: string;
  /** World meters (x east, y up, z south), relative to the unit when following. */
  position: { x: number; y: number; z: number };
  /** Orbit target. */
  target: { x: number; y: number; z: number };
  /** Formation id to track instead of a fixed target. */
  followFormationId?: string;
  /** Close views rotate with the formation. Offsets below are in its
   * frame at this heading in radians (east = 0, south = pi / 2). */
  referenceHeading?: number;
}

// Widen the lens in portrait. Moving farther back would put the eye on
// the far side of the road, behind both the stone wall and the rail fence.
export function frameVantage(vantage: Vantage, aspect: number, heading?: number) {
  const house = vantage.id === "house";
  const zoom = house ? Math.min(1, Math.max(.29, aspect / 1.23))
    : vantage.id === "flank" ? Math.min(1, Math.max(.45, aspect / .85)) : 1;
  const south = vantage.position.z - vantage.target.z;
  const z = vantage.target.z + south * (house ? zoom : 1);
  const angle = heading === undefined || vantage.referenceHeading === undefined
    ? 0 : heading - vantage.referenceHeading;
  const c = Math.cos(angle), s = Math.sin(angle);
  return {
    x: c * vantage.position.x - s * z,
    z: s * vantage.position.x + c * z,
    targetX: c * vantage.target.x - s * vantage.target.z,
    targetZ: s * vantage.target.x + c * vantage.target.z,
    zoom,
  };
}

/**
 * Cinematic vantage points around the field. Elevations are offsets above the
 * terrain; the host adds ground height when applying them.
 */
export function vantagePoints(projection: Projection): Vantage[] {
  const carter = projection.toWorld(35.9224, -86.8597);
  const winstead = projection.toWorld(35.9096, -86.862);
  const granger = projection.toWorld(35.9297, -86.856);
  const assaultPlain = projection.toWorld(35.917, -86.8595);

  return [
    {
      id: "ranks",
      label: "In the ranks",
      // Offsets relative to Cleburne. Look diagonally along both ranks.
      position: { x: 16.98, y: 1.49, z: 4.29 },
      target: { x: 5.1, y: .35, z: -.57 },
      referenceHeading: -Math.PI / 2,
      followFormationId: "conf-cleburne-division",
    },
    {
      id: "house",
      label: "Carter House",
      position: { x: carter.x + 19.5, y: 2.54, z: carter.y + 9.6 },
      target: { x: carter.x + 1, y: 3.55, z: carter.y - 0.2 },
    },
    {
      id: "salient",
      label: "Salient",
      position: { x: carter.x + 90, y: 64, z: carter.y + 560 },
      target: { x: carter.x, y: 8, z: carter.y - 40 },
    },
    {
      id: "winstead",
      label: "Winstead Hill",
      position: { x: winstead.x - 40, y: 84, z: winstead.y + 60 },
      target: { x: assaultPlain.x, y: 0, z: assaultPlain.y - 520 },
    },
    {
      id: "granger",
      label: "Fort Granger",
      position: { x: granger.x + 60, y: 46, z: granger.y - 220 },
      target: { x: carter.x + 60, y: 6, z: carter.y },
    },
    {
      id: "flank",
      label: "Cavalry",
      position: { x: 20.73, y: 1.62, z: 8.68 },
      target: { x: 7.1, y: .81, z: .24 },
      referenceHeading: 1.916,
      followFormationId: "union-wilson-cavalry",
    },
    {
      id: "charge",
      label: "Cleburne’s division",
      position: { x: 81, y: 32, z: 64 },
      target: { x: -6, y: 9, z: -67 },
      followFormationId: "conf-cleburne-division",
    },
  ];
}

/** Frame the bend in the scenario's Harpeth layer, looking downriver.
 * This is an illustrative view, not a claim about a precise crossing site. */
export function riverVantage(projection: Projection): Vantage {
  const bank = projection.toWorld(35.9291, -86.8615);
  const bend = projection.toWorld(35.9318, -86.8586);
  return {
    id: "river", label: "Harpeth River",
    position: { x: bank.x - 62, y: 48, z: bank.y + 88 },
    target: { x: bend.x - 145, y: 0, z: bend.y + 137 },
  };
}
