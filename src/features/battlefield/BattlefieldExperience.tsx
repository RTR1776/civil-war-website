"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";

import Walkthrough from "./walkthrough/Walkthrough";
import { startWalkthrough, type WalkthroughPlayer } from "./walkthrough/player";
import CanvasBattlefield from "@/features/battlefield/CanvasBattlefield";
import ControlDock from "@/features/battlefield/ControlDock";
import EpilogueOverlay from "@/features/battlefield/EpilogueOverlay";
import IntelCard from "@/features/battlefield/IntelCard";
import IntroOverlay from "@/features/battlefield/IntroOverlay";
import PresentDayMapbox from "@/features/battlefield/PresentDayMapbox";
import RecordsPanel from "@/features/battlefield/RecordsPanel";
import StoryRail from "@/features/battlefield/StoryRail";
import VoiceCard from "@/features/battlefield/VoiceCard";
import VoicesPanel from "@/features/battlefield/VoicesPanel";
import { useBattlefieldAudio } from "@/features/battlefield/useBattlefieldAudio";
import { currentPermalinkUrl, usePermalink } from "@/features/battlefield/usePermalink";
import { decodePermalink, type PermalinkView } from "@/lib/battle/permalink";
import { useBattleStore } from "@/lib/battle/store";
import { loadScenarioData } from "@/lib/battle/scenarioLoader";
import { formatBattleClock } from "@/lib/battle/time";
import { validateScenarioData } from "@/lib/battle/validation";

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim();
// Data lives under the app's base path when hosted on a subpath (GitHub Pages).
const DATA_ROOT = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/data/franklin`;

// The 3D battlefield pulls in three.js, so it loads only when opened.
const Battlefield3D = dynamic(
  () => import("@/features/battlefield/three/Battlefield3D"),
  {
    ssr: false,
    loading: () => (
      <div className="status-veil">
        <p className="status-line">Raising the field&hellip;</p>
      </div>
    ),
  },
);

function BeatCaption() {
  const data = useBattleStore((state) => state.data);
  const activeBeatId = useBattleStore((state) => state.storyState.activeBeatId);
  const guidedMode = useBattleStore((state) => state.uiState.guidedMode);

  const beat = useMemo(
    () => data?.narrativeBeats.find((entry) => entry.id === activeBeatId) ?? null,
    [activeBeatId, data],
  );

  if (!beat || !guidedMode) {
    return null;
  }

  return (
    <div className="beat-caption" data-testid="beat-caption" key={beat.id}>
      <p className="caption-time">
        {formatBattleClock(Date.parse(beat.time))}
        {beat.confidence === "inferred" ? <span className="confidence-chip inferred">Inferred</span> : null}
      </p>
      <h2>{beat.title}</h2>
      <p className="caption-body">{beat.description}</p>
    </div>
  );
}

function HoveredEventToast() {
  const data = useBattleStore((state) => state.data);
  const hoveredEventId = useBattleStore((state) => state.uiState.hoveredEventId);

  const event = useMemo(
    () => data?.timelineEvents.find((entry) => entry.id === hoveredEventId) ?? null,
    [data, hoveredEventId],
  );

  if (!event) {
    return null;
  }

  return (
    <div className="event-toast" role="status">
      <span>{formatBattleClock(Date.parse(event.time))}</span>
      <strong>{event.title}</strong>
      <small>{event.detail}</small>
    </div>
  );
}

export default function BattlefieldExperience() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [film, setFilm] = useState<WalkthroughPlayer | null>(null);
  const watching = Boolean(film);
  const launchButton = useRef<HTMLElement | null>(null);
  useEffect(() => () => film?.dispose(), [film]);
  const [showIntro, setShowIntro] = useState(true);
  const [openingCue, setOpeningCue] = useState<number | null>(null);
  const [showEpilogue, setShowEpilogue] = useState(false);
  const [showRecords, setShowRecords] = useState(false);
  const [showVoices, setShowVoices] = useState(false);
  const [railOpen, setRailOpen] = useState(
    () => typeof window === "undefined" || window.innerWidth > 900,
  );
  const [satelliteView, setSatelliteView] = useState(false);
  const [view3d, setView3d] = useState(false);
  const [fieldEntry, setFieldEntry] = useState<"ranks" | "house">("ranks");
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0.65);
  const [copied, setCopied] = useState(false);

  const data = useBattleStore((state) => state.data);
  const sidebarMode = useBattleStore((state) => state.uiState.sidebarMode);
  const guidedMode = useBattleStore((state) => state.uiState.guidedMode);
  const storyComplete = useBattleStore((state) => state.storyState.storyComplete);
  const selectedFormationId = useBattleStore((state) => state.uiState.selectedFormationId);
  const setData = useBattleStore((state) => state.setData);
  const setSidebarMode = useBattleStore((state) => state.setSidebarMode);
  const beginStory = useBattleStore((state) => state.beginStory);
  const acknowledgeStoryComplete = useBattleStore((state) => state.acknowledgeStoryComplete);

  const storyActive = sidebarMode === "story" && guidedMode && !view3d && !satelliteView;
  const permalinkView: PermalinkView = view3d
    ? "3d"
    : satelliteView
      ? "satellite"
      : storyActive
        ? "story"
        : "explore";

  useBattlefieldAudio(data, audioEnabled && !watching, audioVolume);
  usePermalink({ view: permalinkView, sound: audioEnabled, active: !watching && !showIntro && Boolean(data) });

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReducedMotion(query.matches);
    setReducedMotion(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        const bundle = await loadScenarioData(DATA_ROOT);
        const validation = validateScenarioData(bundle);

        if (!cancelled) {
          setValidationErrors(validation.errors);
          setData(bundle);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Failed to load battle data");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [setData]);

  // A shared link lands on its moment rather than the title card.
  useEffect(() => {
    if (!data || typeof window === "undefined") {
      return;
    }

    const link = decodePermalink(window.location.hash, Date.parse(data.manifest.timeStart));
    if (Object.keys(link).length === 0) {
      return;
    }

    const store = useBattleStore.getState();
    setShowIntro(false);

    if (link.view === "3d") {
      setView3d(true);
      setRailOpen(false);
    } else if (link.view === "satellite" && MAPBOX_TOKEN) {
      setSatelliteView(true);
    }

    if (link.view === "story") {
      store.setSidebarMode("story");
    } else if (link.view) {
      store.setSidebarMode("analyze");
    }

    if (link.timeMs !== undefined) {
      store.seek(link.timeMs);
      store.pause();
    }

    if (link.formationId) {
      store.selectFormation(link.formationId);
    }

    const voice = link.voiceId
      ? data.voices.find((entry) => entry.id === link.voiceId)
      : undefined;
    if (voice) {
      store.cueVoice(voice);
    }

    if (link.sound) {
      setAudioEnabled(true);
    }
    // Applied once, from the address the visitor arrived on.
  }, [data]);

  // Guided playback reaching the end of the timeline raises the epilogue.
  useEffect(() => {
    if (storyComplete) {
      setShowEpilogue(true);
      acknowledgeStoryComplete();
    }
  }, [acknowledgeStoryComplete, storyComplete]);

  // Global keyboard control.
  useEffect(() => {
    if (watching) return;
    const onKey = (event: KeyboardEvent) => {
      if (showIntro || event.target instanceof HTMLInputElement ||
          (event.target instanceof HTMLElement && event.target.closest("summary"))) {
        return;
      }

      const store = useBattleStore.getState();

      if (event.key === " " && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        store.togglePlayback();
      } else if (event.key === "ArrowLeft") {
        store.seek(store.simulationState.simTimeMs - 15 * 60 * 1000);
      } else if (event.key === "ArrowRight") {
        store.seek(store.simulationState.simTimeMs + 15 * 60 * 1000);
      } else if (event.key === "Escape") {
        if (showEpilogue) {
          setShowEpilogue(false);
        } else if (showRecords) {
          setShowRecords(false);
        } else if (showVoices) {
          setShowVoices(false);
        } else if (store.uiState.selectedFormationId) {
          store.selectFormation(null);
        }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showEpilogue, showIntro, showRecords, showVoices, watching]);

  if (loading) {
    return (
      <div className="status-veil" data-testid="loading-veil">
        <p className="status-line">Raising the colors&hellip;</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="status-veil">
        <p className="status-line error" role="alert">
          {error ?? "Battle data not available."}
        </p>
      </div>
    );
  }

  const handleBeginStory = () => {
    setShowIntro(false);
    setShowEpilogue(false);
    setShowVoices(false);
    setShowRecords(false);
    setSatelliteView(false);
    setView3d(false);
    beginStory();
  };

  const handleExplore = () => {
    setShowIntro(false);
    setShowEpilogue(false);
    setSidebarMode("analyze");
  };

  const watch = () => {
    if (film) return;
    launchButton.current = showIntro ? null : document.activeElement as HTMLElement | null;
    if (showIntro) handleExplore();
    setFilm(startWalkthrough());
  };

  const exitFilm = () => {
    film?.dispose();
    setFilm(null);
    requestAnimationFrame(() => {
      const target = launchButton.current;
      const fallback = document.querySelector<HTMLButtonElement>('[data-testid="mode-walkthrough"]');
      (target?.isConnected && target !== document.body ? target : fallback)?.focus({ preventScroll: true });
    });
  };

  const handleEnterField = (view: "ranks" | "house") => {
    setFieldEntry(view);
    handleExplore();
    setRailOpen(false);
    // Both entry views begin at the start of the assault.
    // Returning via the view switcher always preserves the visitor's time.
    const store = useBattleStore.getState();
    store.seek(Date.parse(`${data.manifest.date}T16:00:00-06:00`));
    store.pause();
    // Start with an unobstructed field. The next account still appears on cue.
    setOpeningCue(useBattleStore.getState().storyState.voiceCue);
    setView3d(true);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(currentPermalinkUrl(permalinkView, audioEnabled));
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard access can be refused; the address bar already carries the
      // same link, so there is nothing to recover.
    }
  };

  return (
    <>
    <div className="stage-root" data-testid="battlefield-app" data-mode={sidebarMode} inert={watching} data-watching={watching || undefined}>
      {showIntro || view3d ? null : satelliteView && MAPBOX_TOKEN ? (
        <SatelliteStage />
      ) : (
        <CanvasBattlefield bundle={data} attract={false} reducedMotion={reducedMotion} suspended={watching} />
      )}
      {view3d || film ? (
        <Battlefield3D bundle={data} reducedMotion={reducedMotion} initialVantage={fieldEntry} film={film} />
      ) : null}

      {!showIntro ? (
        <>
          <header className="hud-top">
            <div className="hud-title">
              <p className="eyebrow">November 30, 1864</p>
              <h1>{data.manifest.name}</h1>
            </div>

            <div className="hud-actions">
            <div className="hud-modes" role="group" aria-label="View mode">
              <button
                type="button"
                className={storyActive ? "active" : ""}
                data-testid="mode-story"
                onClick={() => {
                  setSatelliteView(false);
                  setView3d(false);
                  if (!storyActive) {
                    if (window.innerWidth > 900) setRailOpen(true);
                    beginStory();
                  }
                }}
              >
                Story
              </button>
              <button
                type="button"
                className={sidebarMode === "analyze" && !satelliteView && !view3d ? "active" : ""}
                data-testid="mode-explore"
                onClick={() => {
                  setSatelliteView(false);
                  setView3d(false);
                  setSidebarMode("analyze");
                }}
              >
                Explore
              </button>
              <button
                type="button"
                className={view3d ? "active" : ""}
                data-testid="mode-3d"
                onClick={() => {
                  setSatelliteView(false);
                  setRailOpen(false);
                  setView3d(true);
                }}
              >
                3D Field
              </button>
              <button type="button" data-testid="mode-walkthrough" aria-label="Watch the walkthrough" onClick={watch}>
                Walkthrough
              </button>
              {MAPBOX_TOKEN ? (
                <button
                  type="button"
                  className={satelliteView ? "active" : ""}
                  data-testid="mode-satellite"
                  onClick={() => {
                    setSatelliteView(true);
                    setView3d(false);
                    setSidebarMode("analyze");
                  }}
                >
                  Satellite
                </button>
              ) : null}
              <button
                type="button"
                className={showVoices ? "active" : ""}
                data-testid="mode-voices"
                onClick={() => {
                  setShowVoices((open) => !open);
                  setShowRecords(false);
                }}
              >
                Voices
              </button>
              <button
                type="button"
                className={showRecords ? "active" : ""}
                data-testid="mode-records"
                onClick={() => {
                  setShowRecords((open) => !open);
                  setShowVoices(false);
                }}
              >
                Records
              </button>
            </div>

            <button
              type="button"
              className={`share-button ${copied ? "copied" : ""}`}
              data-testid="share-link"
              onClick={handleCopyLink}
              aria-label="Copy a link to this moment"
              title="Copy a link to this moment"
            >
              {copied ? (
                <span className="share-label">Link copied</span>
              ) : (
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path
                    d="M8.4 11.6a3.4 3.4 0 0 0 5 .3l2.2-2.2a3.4 3.4 0 0 0-4.8-4.8l-1.2 1.2M11.6 8.4a3.4 3.4 0 0 0-5-.3l-2.2 2.2a3.4 3.4 0 0 0 4.8 4.8l1.2-1.2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </button>
            </div>
          </header>

          <button
            type="button"
            className={`rail-toggle ${railOpen ? "open" : ""}`}
            aria-expanded={railOpen}
            aria-controls="story-rail"
            onClick={() => setRailOpen((open) => !open)}
          >
            {railOpen ? "‹" : "›"} <span>Chapters</span>
          </button>

          <div id="story-rail" className={`rail-wrap ${railOpen ? "open" : ""}`}>
            <StoryRail bundle={data} onOpenEpilogue={() => setShowEpilogue(true)} />
          </div>

          {!satelliteView && !view3d ? <BeatCaption /> : null}
          <VoiceCard
            suspended={watching}
            initiallyDismissedCue={openingCue}
            bundle={data}
            onOpenVoices={() => {
              setShowVoices(true);
              setShowRecords(false);
            }}
          />
          <HoveredEventToast />
          <ControlDock
            bundle={data}
            audioEnabled={audioEnabled}
            audioVolume={audioVolume}
            onToggleAudio={() => setAudioEnabled((on) => !on)}
            onChangeAudioVolume={setAudioVolume}
          />
          {selectedFormationId ? <IntelCard bundle={data} /> : null}
          {showVoices ? (
            <VoicesPanel bundle={data} onClose={() => setShowVoices(false)} />
          ) : null}
          {showRecords ? (
            <RecordsPanel
              bundle={data}
              validationErrors={validationErrors}
              onClose={() => setShowRecords(false)}
            />
          ) : null}
        </>
      ) : null}

      {showIntro ? (
        <IntroOverlay
          onWatch={watch}
          onBeginStory={handleBeginStory}
          onExplore={handleExplore}
          onEnterField={handleEnterField}
        />
      ) : null}

      {showEpilogue ? (
        <EpilogueOverlay
          bundle={data}
          onReplay={handleBeginStory}
          onExplore={() => {
            setShowEpilogue(false);
            handleExplore();
          }}
          onClose={() => setShowEpilogue(false)}
        />
      ) : null}
    </div>
    {film && <Walkthrough player={film} onExit={exitFilm} />}
    </>
  );
}

function SatelliteStage() {
  const data = useBattleStore((state) => state.data);
  const selectedFormationId = useBattleStore((state) => state.uiState.selectedFormationId);
  const selectFormation = useBattleStore((state) => state.selectFormation);
  const activeBeatId = useBattleStore((state) => state.storyState.activeBeatId);
  const displayTime = useBattleStore(
    (state) => Math.round(state.simulationState.simTimeMs / 1000) * 1000,
  );

  if (!data) {
    return null;
  }

  return (
    <div className="satellite-stage">
      <PresentDayMapbox
        manifest={data.manifest}
        formations={data.formations}
        movementKeyframes={data.movementKeyframes}
        mapLabels={data.mapLabels}
        narrativeBeats={data.narrativeBeats}
        chapters={data.chapters}
        mapLayerPack={data.mapLayerPack}
        selectedTime={displayTime}
        activeBeatId={activeBeatId}
        guidedMode={false}
        selectedFormationId={selectedFormationId}
        mapMode="modern"
        onSelectFormation={selectFormation}
      />
    </div>
  );
}
