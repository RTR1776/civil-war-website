import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startWalkthrough, type WalkthroughPlayer } from "./player";
import { duration, starts } from "./story";

class Recording {
  src = "";
  currentTime = 0;
  paused = true;
  muted = false;
  readyState = 0;
  onloadedmetadata?: () => void;
  onerror?: () => void;
  onended?: () => void;
  ontimeupdate?: () => void;
  play = vi.fn(async () => { this.paused = false; });
  pause = vi.fn(() => { this.paused = true; });
  removeAttribute = vi.fn();
  load = vi.fn();
}

describe("walkthrough playback", () => {
  let player: WalkthroughPlayer;
  let audio: Recording;
  beforeEach(() => {
    vi.useFakeTimers();
    audio = new Recording();
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("document", { getElementById: () => null });
    vi.stubGlobal("Audio", class { constructor() { return audio; } });
  });
  afterEach(() => {
    player?.dispose();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("plays only on entry and queues chapter seeks while the metadata loads", () => {
    expect(audio.play).not.toHaveBeenCalled();
    player = startWalkthrough();
    expect(audio.src).toMatch(/walkthrough\/franklin\.mp3$/);
    expect(audio.play).toHaveBeenCalledOnce();
    player.pause();
    player.seek(starts[2]);
    player.seek(starts[3]);
    expect(player.readTime()).toBe(starts[3]);
    audio.readyState = 1;
    audio.onloadedmetadata?.();
    expect(audio.currentTime).toBe(starts[3]);
    expect(audio.paused).toBe(true);
    player.play();
    player.toggleMute();
    expect(audio.muted).toBe(true);
    audio.currentTime += 1;
    audio.ontimeupdate?.();
    expect(player.snapshot().seconds).toBe(audio.currentTime);
    audio.onended?.();
    expect(player.snapshot()).toMatchObject({ ended: true, seconds: duration, playing: false });
    player.play();
    expect(audio.currentTime).toBe(0);
    player.dispose();
    expect(audio.paused).toBe(true);
    expect(audio.removeAttribute).toHaveBeenCalledWith("src");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("remains paused if the browser asks for a new playback gesture", async () => {
    audio.play.mockRejectedValueOnce(new DOMException("gesture", "NotAllowedError"));
    player = startWalkthrough();
    await vi.advanceTimersByTimeAsync(300);
    expect(player.snapshot()).toMatchObject({ playing: false, blocked: true, seconds: 0 });
    player.play();
    expect(player.snapshot()).toMatchObject({ playing: true, blocked: false });
  });

  it("continues with timed captions if the audio cannot decode", () => {
    player = startWalkthrough();
    audio.currentTime = 12;
    audio.ontimeupdate?.();
    audio.onerror?.();
    expect(player.snapshot().silent).toBe(true);
    vi.advanceTimersByTime(1500);
    expect(player.snapshot().seconds).toBeCloseTo(13.5);
    player.pause();
    vi.advanceTimersByTime(5000);
    expect(player.snapshot().seconds).toBeCloseTo(13.5);
    player.seek(duration - .2);
    player.play();
    vi.advanceTimersByTime(400);
    expect(player.snapshot().ended).toBe(true);
  });
});
