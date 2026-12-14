import { duration, root } from "./story";

export interface Playback {
  seconds: number;
  playing: boolean;
  live: boolean;
  silent: boolean;
  muted: boolean;
  blocked: boolean;
  ended: boolean;
}

/** One media clock for the film, completely independent of the battle store.
 * Created synchronously by the Watch button, including on touch devices. */
export function startWalkthrough() {
  let state: Playback = { seconds: 0, playing: false, live: false, silent: false, muted: false, blocked: false, ended: false };
  const listeners = new Set<() => void>();
  let stopped = false;
  let seekTo: number | undefined;
  let lastTick = 0;
  let request = 0;
  const audio = typeof Audio !== "undefined" ? new Audio() : null;

  function update(patch: Partial<Playback>) {
    if (stopped) return;
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  }
  function readTime() {
    if (state.silent || !audio) return state.seconds;
    return seekTo ?? Math.min(audio.currentTime, duration);
  }
  function tick() {
    if (stopped || !state.playing) return;
    const now = performance.now();
    const seconds = state.silent ? state.seconds + (now - lastTick) / 1000 : readTime();
    lastTick = now;
    if (seconds >= duration && state.silent) finish();
    else if (seconds !== state.seconds) update({ seconds });
  }
  function finish() {
    update({ playing: false, ended: true, seconds: duration });
  }
  function pause() {
    request++;
    tick();
    audio?.pause();
    update({ playing: false });
  }
  function seek(time: number) {
    const seconds = Math.max(0, Math.min(duration, time));
    lastTick = performance.now();
    if (seconds >= duration) pause();
    if (audio && !state.silent) {
      if (audio.readyState < 1) seekTo = seconds;
      else {
        seekTo = undefined;
        audio.currentTime = seconds;
      }
    }
    update({ seconds, ended: seconds >= duration });
  }
  function silent() {
    if (stopped || state.silent) return;
    request++;
    lastTick = performance.now();
    update({ silent: true, blocked: false });
    audio?.pause();
  }
  function play() {
    if (stopped) return;
    if (state.ended) seek(0);
    lastTick = performance.now();
    update({ playing: true, blocked: false });
    if (!audio || state.silent) return silent();
    const id = ++request;
    try {
      void audio.play().catch((error: DOMException) => {
        if (stopped || request !== id) return;
        if (error.name === "NotAllowedError") update({ playing: false, blocked: true });
        else if (error.name !== "AbortError") silent();
      });
    } catch {
      silent();
    }
  }
  if (audio) {
    audio.onloadedmetadata = () => { if (seekTo !== undefined) seek(seekTo); };
    audio.ontimeupdate = tick;
    audio.onpause = () => {
      if (!state.silent && !audio.ended && audio.paused && state.playing) {
        tick();
        update({ playing: false });
      }
    };
    audio.onended = finish;
    audio.onerror = silent;
    // A single-file private copy can carry an inert, undecoded MP3.
    audio.src = document.getElementById("franklin-recording")?.textContent || root + "/franklin.mp3";
  }
  const timer = window.setInterval(tick, 100);
  play();
  return {
    snapshot: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    reportLive(live: boolean) { if (state.live !== live) update({ live }); },
    readTime, seek, pause, play,
    toggleMute() {
      if (!audio || state.silent) return;
      audio.muted = !state.muted;
      update({ muted: audio.muted });
    },
    dispose() {
      if (stopped) return;
      stopped = true;
      window.clearInterval(timer);
      listeners.clear();
      if (audio) {
        audio.onloadedmetadata = audio.ontimeupdate = audio.onpause = audio.onended = audio.onerror = null;
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
    },
  };
}

export type WalkthroughPlayer = ReturnType<typeof startWalkthrough>;
