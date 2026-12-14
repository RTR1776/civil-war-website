"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";

import type { WalkthroughPlayer } from "./player";
import { captionAt, chapterAt, chapters, duration, reading, root, shotAt, stamp, starts } from "./story";

const shortTitles = ["Spring Hill", "The Harpeth", "Carter House", "Carnton", "Nashville"];
const number = (n: number) => String(n + 1).padStart(2, "0");

export default function Walkthrough({ player, onExit }: { player: WalkthroughPlayer; onExit: () => void }) {
  const { seconds, playing, live, silent, muted, blocked, ended } =
    useSyncExternalStore(player.subscribe, player.snapshot, player.snapshot);
  const [cc, setCC] = useState(true);
  const [readingScript, setReadingScript] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const notes = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const index = chapterAt(seconds);
  const chapter = chapters[index];
  const shot = shotAt(seconds).current;
  const action = ended ? "Replay" : playing ? "Pause" : seconds === 0 ? "Play" : "Resume";
  const toggle = playing ? player.pause : player.play;
  const jump = (to: number) => player.seek(starts[Math.max(0, Math.min(chapters.length - 1, to))]);

  useEffect(() => {
    dialog.current?.focus({ preventScroll: true });
    const hide = () => { if (document.hidden) player.pause(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", player.pause);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", player.pause);
    };
  }, [player]);

  function openNotes() {
    player.pause();
    setReadingScript(true);
    requestAnimationFrame(() => {
      const sheet = notes.current;
      sheet?.querySelector("button")?.focus({ preventScroll: true });
      const here = sheet?.querySelector<HTMLElement>('[aria-current="step"]');
      if (here && sheet) sheet.scrollTop = Math.max(0, here.offsetTop - 100);
    });
  }

  function closeNotes() {
    setReadingScript(false);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (readingScript) closeNotes();
      else onExit();
    } else if (event.key === "Tab") {
      const host = readingScript ? notes.current : dialog.current;
      const items = host?.querySelectorAll<HTMLElement>("button:enabled, input, a[href]");
      if (!items?.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (event.target === first || event.target === host)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && event.target === last) {
        event.preventDefault();
        first.focus();
      }
    } else if (!readingScript && !event.repeat && !(event.target instanceof HTMLInputElement)) {
      if (event.key === " " && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        toggle();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        jump(index + (event.key === "ArrowLeft" ? -1 : 1));
      }
    }
  }

  return (
    <div className="walk" ref={dialog} role="dialog" aria-modal="true" aria-label="Battle of Franklin walkthrough"
      tabIndex={-1} data-testid="walkthrough" onKeyDown={keyDown} data-renderer={live ? "field" : "still"}>
      {!live && (
        // Locally rendered from the matching 3D camera. Also covers initial loading and context loss.
        <div className={"walk-still shot-" + shot.view} aria-hidden="true" data-still={shot.still}
          style={{ backgroundImage: 'url("' + root + "/" + shot.still + '.webp")' }} />
      )}
      <div className="walk-frame" inert={readingScript}>
        <header className="walk-head">
          <div aria-live="polite" aria-atomic="true">
            <p className="walk-kicker">Chapter {number(index)} / 05 <span>·</span> {chapter.date}</p>
            <h2 data-testid="walk-title">{chapter.title}</h2>
          </div>
          <button type="button" data-testid="walk-exit" className="walk-exit" onClick={onExit}>
            <span aria-hidden="true">←</span> Exit to Explore
          </button>
        </header>
        <div className="walk-foot">
          <div className="walk-captions">
            {ended ? <p>End of the walkthrough</p> : (cc || silent) && (
              <p data-testid="walk-caption">{captionAt(seconds).text}</p>
            )}
          </div>
          <div className="walk-deck">
            <div className="walk-location" data-testid="walk-location">
              <span>{live ? "3D interpretation" : "Still interpretation"}</span> · {shot.label}
            </div>
            {(blocked || silent) && (
              <p role="status" className="walk-notice">{silent
                ? "Audio unavailable. Following the timed captions."
                : "Playback paused by your browser. Select Play or Resume to listen."}</p>
            )}
            <div className="walk-controls" data-silent={silent || undefined}>
              <button type="button" className="walk-play" onClick={toggle} data-testid="walk-play">
                <svg viewBox="0 0 20 20" width="17" height="17" fill="currentColor" aria-hidden="true">
                  <path d={playing ? "M4 3h4v14H4zm8 0h4v14h-4z" : "M4 2v16l14-8z"} />
                </svg>{action}
              </button>
              <div className="walk-scrub">
                <time>{stamp(seconds)}</time>
                <input type="range" data-testid="walk-seek" min={0} step={0.005} max={duration} value={seconds}
                  aria-label="Walkthrough position" aria-valuetext={stamp(seconds) + " of " + stamp(Math.round(duration))}
                  onInput={(event) => player.seek(Number(event.currentTarget.value))}
                  style={{ backgroundSize: (seconds / duration * 100) + "% 3px, 100% 3px" }} />
                <time>{stamp(Math.round(duration))}</time>
              </div>
              {!silent && (
                <button type="button" className="walk-volume" data-testid="walk-mute" aria-label={muted ? "Unmute narration" : "Mute narration"}
                  onClick={() => { if (!muted) setCC(true); player.toggleMute(); }}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 9h4l5-4v14l-5-4H3z"/>
                    <path d={muted ? "M16 10l5 5m0-5-5 5" : "M16 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12"}/>
                  </svg>
                </button>
              )}
              <button type="button" className="walk-cc" data-testid="walk-cc" aria-label="Captions" aria-pressed={cc || silent}
                disabled={silent} onClick={() => setCC(!cc)}>CC</button>
              <button type="button" data-testid="walk-transcript" className="walk-text" onClick={openNotes} ref={trigger}
                aria-label="Transcript and sources">Transcript <span>&amp; sources</span></button>
            </div>
            <nav className="walk-nav" aria-label="Walkthrough chapters">
              {chapters.map((item, i) => (
                <button key={item.title} type="button" data-testid={"walk-chapter-" + i}
                  aria-label={"Chapter " + (i + 1) + ". " + item.title} aria-current={i === index ? "step" : undefined}
                  onClick={() => jump(i)}>
                  <span>{number(i)}</span> {shortTitles[i]}
                </button>
              ))}
            </nav>
          </div>
        </div>
      </div>
      {readingScript && (
        <div className="walk-scrim">
          <section ref={notes} className="walk-notes" aria-labelledby="walk-notes-title" data-testid="walk-notes">
            <header>
              <h2 id="walk-notes-title">Transcript &amp; sources</h2>
              <button type="button" data-testid="walk-back" onClick={closeNotes}>Back <span aria-hidden="true">×</span></button>
            </header>
            <p className="walk-note">The views are interpretations of Franklin. Light, terrain, trees and figures are approximate.
              Spring Hill, Carnton, its cemetery and Nashville are outside these views. The house shown is the Carter House.</p>
            {chapters.map((section, i) => (
              <article key={section.title} aria-current={i === index ? "step" : undefined}>
                <button type="button" onClick={() => { jump(i); closeNotes(); }} data-testid={"walk-jump-" + i}>
                  <time>{stamp(starts[i])}</time> {section.title}
                </button>
                <p>{section.cues.map((cue) => cue.text).join(" ")}</p>
                {i === 2 && <aside>The state archaeology report places the battle within a longer history of domestic life on this farm. The Trust documents who sheltered in the basement.</aside>}
                {reading[i].map(([credit, title, href]) => (
                  <a key={href} href={href} target="_blank" rel="noopener noreferrer">
                    {credit} · {title} <span aria-hidden="true">↗</span>
                  </a>
                ))}
              </article>
            ))}
            <p className="walk-note">Original script, Blender artwork and field views. The narrator uses
              <a href="https://huggingface.co/KittenML/kitten-tts-nano-0.1" target="_blank" rel="noopener noreferrer"> KittenTTS Nano</a> (Apache 2.0).{" "}
              <a href="https://github.com/RTR1776/civil-war-website/blob/franklin-preview/CREDITS.md" target="_blank" rel="noopener noreferrer">
                Audio, art and license credits ↗
              </a>
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
