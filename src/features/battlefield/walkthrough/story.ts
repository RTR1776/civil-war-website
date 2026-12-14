import tour from "./tour.json";

export const { chapters, duration } = tour;
export const starts = chapters.map(({ cues }) => cues[0].at);
export const root = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/walkthrough";

export function stamp(seconds: number) {
  const n = Math.floor(seconds);
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}

export function chapterAt(seconds: number) {
  return starts.reduce((index, start, i) => seconds >= start ? i : index, 0);
}

export function captionAt(seconds: number) {
  const cues = chapters[chapterAt(seconds)].cues;
  return cues.reduce((active, cue) => seconds >= cue.at ? cue : active);
}

const sources = {
  register: ["National Park Service", "Franklin Battlefield registration · significance, PDF pp. 8–9", "https://npgallery.nps.gov/NRHP/GetAsset/NHLS/66000734_text#page=8"],
  house: ["The Battle of Franklin Trust", "Carter House · family, farm, parlor and basement", "https://boft.org/carter-house-history"],
  survey: ["Tennessee Division of Archaeology", "Smith & Nance, Carter House · Report 14 (2010), Summary and Conclusions", "https://www.tn.gov/content/dam/tn/environment/archaeology/documents/reportofinvestigations/arch_roi14_carter_house_2010.pdf#page=152"],
  carnton: ["The Battle of Franklin Trust", "Carnton · field hospital and McGavock cemetery", "https://boft.org/carnton-history"],
  nashville: ["National Park Service", "Nashville · December 15–16, 1864", "https://www.nps.gov/civilwar/search-battles-detail.htm?battleCode=tn038"],
};
export const reading = [
  [sources.register, sources.house],
  [sources.register, sources.house],
  [sources.house, sources.survey, sources.register],
  [sources.carnton],
  [sources.register, sources.nashville, sources.carnton],
];

// Every cut is anchored to a spoken phrase. The scenario starts at noon.
// Light is illustrative, including when the narrator looks back or ahead.
function shot(chapter: number, cue: number, still: string, view: string, clock: string, label: string) {
  return { at: chapters[chapter].cues[cue].at, still, view, label,
    time: Date.parse("1864-11-30T" + clock + ":00-06:00") };
}
export const shots = [
  shot(0, 0, "approach", "winstead", "14:45", "South of Franklin · Spring Hill is off screen"),
  shot(0, 5, "road", "salient", "15:40", "Looking toward Franklin"),
  shot(1, 0, "river", "river", "14:10", "Harpeth River · illustrative bend"),
  shot(1, 2, "town", "granger", "15:15", "Looking south from Fort Granger"),
  shot(1, 3, "farm", "house", "15:45", "Carter House · east front"),
  shot(2, 2, "ranks", "ranks", "16:00", "Fields south of town"),
  shot(2, 4, "dusk", "house", "16:28", "Carter House · east front"),
  shot(3, 0, "twilight", "granger", "16:45", "Franklin at dusk · Carnton is off screen"),
  shot(3, 4, "night", "salient", "17:07", "Franklin after sunset · Carnton is off screen"),
  shot(4, 0, "riverfall", "river", "17:05", "Harpeth River · illustrative bend"),
  shot(4, 2, "distance", "winstead", "16:37", "Looking north · Nashville is off screen"),
  shot(4, 5, "road", "salient", "15:40", "Franklin fields · cemetery is off screen"),
];
export function shotAt(seconds: number) {
  const index = shots.reduce((i, s, j) => seconds >= s.at ? j : i, 0);
  const current = shots[index];
  const end = shots[index + 1]?.at ?? duration;
  const progress = Math.max(0, Math.min(1, (seconds - current.at) / (end - current.at)));
  return { current, progress };
}
