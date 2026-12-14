"use client";

import { useEffect } from "react";

interface IntroOverlayProps {
  onBeginStory: () => void;
  onWatch: () => void;
  onExplore: () => void;
  onEnterField: (view: "ranks" | "house") => void;
}

export default function IntroOverlay({ onBeginStory, onWatch, onExplore, onEnterField }: IntroOverlayProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLButtonElement || event.repeat) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onBeginStory();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBeginStory]);

  return (
    <section className="intro-overlay" data-testid="intro-overlay" aria-labelledby="intro-title">
      <div
        className="intro-plate"
        style={{ backgroundImage: `url("${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/field/franklin.webp")` }}
        aria-hidden="true"
      />
      <div className="intro-inner">
        <div className="intro-copy">
          <p className="intro-date">Franklin, Tennessee <span aria-hidden="true">✦</span> November 30, 1864</p>
          <h1 id="intro-title" className="intro-title">
            <span>The Battle of</span>{" "}Franklin
          </h1>
          <p className="intro-sub">
            At four in the afternoon, the Army of Tennessee stepped into the open fields south of town.
            In half an hour the sun would set. The fighting would last until nine.
          </p>
          <div className="intro-actions">
            <button type="button" className="field-entry" data-testid="intro-field" onClick={() => onEnterField("ranks")}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10" />
              </svg>
              Enter the 3D field
            </button>
            <button type="button" className="watch-entry" data-testid="intro-walkthrough" onClick={onWatch}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <path d="M10 9v6l5-3z" fill="currentColor"/>
              </svg>
              Watch the walkthrough
              <small>Narrated · 2:26</small>
            </button>
            <button type="button" data-testid="intro-begin" onClick={onBeginStory}>
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M6 3.5v17L20 12z" />
              </svg>
              Play the story
            </button>
            <button type="button" data-testid="intro-explore" onClick={onExplore}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="m2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15" />
              </svg>
              Explore the map
            </button>
          </div>
        </div>
        <div className="intro-footer">
          <dl className="intro-stats">
            <div><dt>Federal troops</dt><dd>27,000</dd></div>
            <div><dt>Confederate troops</dt><dd>~20,000</dd></div>
            <div><dt>Casualties</dt><dd>~9,300</dd></div>
            <div><dt>Confederate generals lost</dt><dd>6</dd></div>
          </dl>
          <button className="intro-house" type="button" data-testid="intro-house" onClick={() => onEnterField("house")}>
            <span className="house-plate" aria-hidden="true"
              style={{ backgroundImage: `url("${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/field/carter.webp")` }}
            />
            Visit Carter House
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4">
              <path d="M2 10h15m-6-6 6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
