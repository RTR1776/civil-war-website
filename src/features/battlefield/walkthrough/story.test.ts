import { existsSync, statSync } from "node:fs";
import { createProjection } from "@/features/battlefield/engine/projection";
import { riverVantage, vantagePoints } from "@/features/battlefield/three/viewpoints";
import { buildFranklinBundle } from "@/test-utils/franklinFixture";
import { captionAt, chapterAt, chapters, duration, reading, shotAt, shots, starts } from "./story";

describe("Franklin walkthrough", () => {
  it("selects a single caption and chapter at each boundary, including backward seeks", () => {
    expect(starts).toHaveLength(5);
    expect(starts[0]).toBe(0);
    let previous = -1;
    chapters.forEach((chapter, index) => {
      expect(reading[index].length).toBeGreaterThan(0);
      expect(chapterAt(starts[index])).toBe(index);
      if (index > 0) expect(chapterAt(starts[index] - .01)).toBe(index - 1);
      for (const cue of chapter.cues) {
        expect(cue.at).toBeGreaterThan(previous);
        expect(captionAt(cue.at)).toEqual(cue);
        expect(captionAt(cue.at + .01)).toEqual(cue);
        expect(cue.text.trim()).not.toEqual("");
        previous = cue.at;
      }
    });
    expect(previous).toBeLessThan(duration);
    expect(chapterAt(duration)).toBe(4);
    expect(captionAt(0)).toEqual(chapters[0].cues[0]);
  });

  it("matches each cut with a real field camera and a locally rendered fallback", () => {
    const { manifest } = buildFranklinBundle();
    const map = createProjection(manifest.bounds);
    const views = [...vantagePoints(map), riverVantage(map)].map((view) => view.id);
    expect(statSync("public/walkthrough/franklin.mp3").size).toBeGreaterThan(100000);
    shots.forEach((shot, i) => {
      expect(views).toContain(shot.view);
      expect(shot.time).toBeGreaterThanOrEqual(Date.parse(manifest.timeStart));
      expect(shot.time).toBeLessThanOrEqual(Date.parse(manifest.timeEnd));
      expect(existsSync("public/walkthrough/" + shot.still + ".webp")).toBe(true);
      expect(shotAt(shot.at)).toEqual({ current: shot, progress: 0 });
      if (i) expect(shotAt(shot.at - .01).current).toEqual(shots[i - 1]);
    });
    expect(shotAt(duration).progress).toBe(1);
  });

  it("keeps the off-site hospital separate from the Carter House", () => {
    for (const cue of chapters[3].cues) {
      const view = shotAt(cue.at).current;
      expect(view.view).not.toBe("house");
      expect(view.label).toContain("Carnton is off screen");
    }
    expect(new Set(reading.flat().map((ref) => new URL(ref[2]).host)).size).toBe(4);
  });
});
