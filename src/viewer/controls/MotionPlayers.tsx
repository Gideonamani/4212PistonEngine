import React, { useId, useMemo, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Cog,
  Droplet,
  Flame,
  Ghost,
  GripVertical,
  Highlighter,
  Layers,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Shield,
  Snowflake,
  Wind,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { FOCUS_MODES, FOCUS_MODE_LABELS } from '../core/focus-style.mjs';
import { selectableSystemGroups, summarizeSystemView } from './system-view.mjs';
import type { FocusMode, ViewerFeatures, ViewerSnapshot } from '../types';

const SPEEDS = [0.25, 0.5, 1, 2];
const speedName = (speed: number) => `${speed}×`;

const VIEW_ICONS: Record<FocusMode, LucideIcon> = {
  highlight: Highlighter,
  xray: Ghost,
  isolate: Box,
};

const SYSTEM_ICONS: Record<string, LucideIcon> = {
  all: Layers,
  oil: Droplet,
  ignition: Zap,
  intake: Wind,
  exhaust: Flame,
  cooling: Snowflake,
  crank: Cog,
  structure: Shield,
};

export type MotionPlayerSystemView = {
  /** Active component group id ('' when none). */
  group: string;
  /** Whether the selected parts are still exactly that group's parts (see selectionMatchesGroup). */
  groupSelected?: boolean;
  onSelectGroup: (groupId: string) => void;
  /** Number of currently selected/spotlit parts (covers direct 3D clicks as well as group picks). */
  selectedCount: number;
  /** Label of the active selection when not tied to a single group. */
  selectionLabel?: string;
  /** Active display view mode; undefined while no spotlight is active. */
  focusMode?: FocusMode;
  onChooseFocusMode: (mode: FocusMode) => void;
  onClearSelection: () => void;
};

type MotionPlayerProps = {
  features: ViewerFeatures;
  snapshot: ViewerSnapshot;
  /** Explore: lets the player be dragged anywhere over the model (see useFloatingPosition). */
  move?: { grip: React.HTMLAttributes<HTMLElement>; dragArea: React.HTMLAttributes<HTMLElement> };
  /** Dismisses the floating player without opening the controls panel. */
  onClose?: () => void;
  /** Explore: optional system & display view (Highlight / X-ray / Isolate) drawer tucked under the playback row. */
  systemView?: MotionPlayerSystemView;
  className?: string;
};

/**
 * The compact motion player floating over Explore's model while the side controls panel is hidden:
 * Row 1: Motion type header (with dropdown chevron next to title if multiple motions) and progress value.
 * Row 2: Completion status scrubber slider with milestone ticks.
 * Row 3: Action controls on a single line: Reset, Play/Pause hero, Loop toggle, and Speed in-place toggle.
 * Row 4 (optional, tucked by default): Recessed system selector & display view mode (Highlight / X-ray / Isolate).
 * Bottom strip (when Row 4 is available): Always-visible summary of the active system & view with the Sys View / Tuck toggle.
 */
export function CompactMotionPlayer({ features, snapshot, move, onClose, systemView, className = '' }: MotionPlayerProps) {
  const [sysViewOpen, setSysViewOpen] = useState(false);
  const drawerId = useId();

  const systemGroups = useMemo(
    () => (features.components ? selectableSystemGroups(features.components.groups) : []),
    [features.components],
  );

  const motion = features.motion;
  if (!motion) return null;

  const saved = features.savedMotions;
  const isCrank = !saved || !snapshot.savedMotionId || snapshot.savedMotionId === 'operating';
  const angle = snapshot.angle ?? 0;
  const isTwoStroke = snapshot.cycleType === 'two-stroke';
  const maxAngle = isTwoStroke ? 360 : 720;
  const progress = snapshot.motionProgress ?? 0;
  const playing = Boolean(snapshot.playing);
  const loop = Boolean(snapshot.motionLoop);
  const speed = snapshot.motionSpeed ?? 1;

  const activeMotion = saved?.items.find((item) => item.id === (snapshot.savedMotionId || 'operating')) ?? saved?.items[0];
  const motionTitle = isCrank ? 'OPERATING MECHANISM' : (activeMotion?.label.toUpperCase() ?? 'MOTION');
  const reading = isCrank ? `${Math.round(angle)}°` : `${Math.round(progress)}%`;

  const cycleSpeed = () => {
    if (!motion.setSpeed) return;
    const current = snapshot.motionSpeed ?? 1;
    const idx = SPEEDS.indexOf(current);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    motion.setSpeed(next);
  };

  const reset = () => {
    motion.reset();
    if (!isCrank && saved) saved.setProgress(0);
  };

  const showSystemView = Boolean(systemView && features.focus && systemGroups.length > 0);
  const summary = showSystemView && systemView ? summarizeSystemView(systemView, systemGroups) : null;
  const SystemIcon = summary ? (SYSTEM_ICONS[summary.iconKey] ?? Layers) : Layers;
  const selectValue = summary?.matchedGroup
    ? summary.matchedGroup.id
    : summary?.hasSelection
      ? '__selection__'
      : '';

  const handleSystemChange = (value: string) => {
    if (!systemView) return;
    if (!value) systemView.onClearSelection();
    else if (value !== '__selection__') systemView.onSelectGroup(value);
  };

  const positionClass = move
    ? 'w-full'
    : 'absolute inset-x-3 bottom-3 z-20 sm:left-3 sm:right-auto sm:w-[22.5rem] sm:max-w-[calc(100%-1.5rem)]';

  return <div
    className={`${positionClass} overflow-hidden rounded-2xl border border-white/10 bg-panel/95 shadow-2xl backdrop-blur-md ${className}`}
    aria-label="Floating motion player"
  >
    <div className={showSystemView ? 'p-3.5 pb-3' : 'p-3.5'}>
      {/* ROW 1: DRAG HANDLE, ANIMATION TITLE, PROGRESS VALUE & CLOSE */}
      <div {...move?.dragArea} className={`flex items-center justify-between gap-2 pb-1.5 ${move ? 'cursor-grab select-none active:cursor-grabbing' : ''}`}>
        {move && (
          <button
            type="button"
            {...move.grip}
            aria-label="Move floating motion player"
            title="Drag to move player. Arrow keys nudge it; Home or double-click resets its position."
            className="-ml-1.5 flex h-7 w-5 shrink-0 cursor-grab items-center justify-center rounded text-slate-500 outline-none hover:text-slate-200 focus-visible:ring-2 focus-visible:ring-teal-300 active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          {saved && saved.items.length > 1 ? (
            <div className="group relative inline-flex max-w-full items-center gap-1 cursor-pointer rounded has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-300">
              <span className="truncate font-mono text-[11px] font-bold tracking-wider text-teal-300 group-hover:text-teal-200">
                {motionTitle}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-teal-400 group-hover:text-teal-300 pointer-events-none" aria-hidden="true" />
              <select
                aria-label="Motion type"
                value={snapshot.savedMotionId || 'operating'}
                onChange={(event) => saved.select(event.target.value)}
                className="absolute inset-0 w-full cursor-pointer opacity-0"
              >
                {saved.items.map((item) => (
                  <option key={item.id} value={item.id} className="bg-panel text-white">
                    {item.label.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <span className="block truncate font-mono text-[11px] font-bold tracking-wider text-teal-300">
              {motionTitle}
            </span>
          )}
        </div>

        <output className="shrink-0 font-mono text-xs font-bold text-teal-300">{reading}</output>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Hide floating motion player"
            title="Hide floating motion player"
            className="-mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 outline-none hover:bg-slate-800 hover:text-white focus-visible:ring-2 focus-visible:ring-teal-300"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* ROW 2: SCRUBBER SLIDER */}
      <div className="py-1">
        <input
          aria-label={isCrank ? 'Crank angle' : 'Assembly motion progress'}
          type="range"
          min="0"
          max={isCrank ? maxAngle : 100}
          step={isCrank ? 1 : 0.1}
          value={isCrank ? angle : progress}
          onChange={(event) => (isCrank ? motion.setAngle(Number(event.target.value)) : saved?.setProgress(Number(event.target.value)))}
          className="block h-10 w-full accent-teal-400 cursor-pointer"
        />
        <div className="flex justify-between font-mono text-[10px] text-slate-400 select-none px-0.5 -mt-1" aria-hidden="true">
          {isCrank ? (
            isTwoStroke
              ? <><span>0°</span><span>90°</span><span>180°</span><span>270°</span><span>360°</span></>
              : <><span>0°</span><span>180°</span><span>360°</span><span>540°</span><span>720°</span></>
          ) : (
            <><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></>
          )}
        </div>
      </div>

      {/* ROW 3: PLAYER BUTTONS */}
      <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-white/10">
        <button
          type="button"
          aria-label="Reset motion to start"
          title="Reset motion to start"
          onClick={reset}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/5 active:bg-white/10 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-teal-300"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => motion.setPlaying(!playing)}
          aria-label={playing ? 'Pause mechanism' : 'Play mechanism'}
          aria-pressed={playing}
          className="flex-1 flex h-11 items-center justify-center gap-2 rounded-xl bg-teal-400 hover:bg-teal-300 active:scale-[0.98] text-xs font-bold text-slate-950 shadow-md shadow-teal-400/20 transition-all outline-none focus-visible:ring-2 focus-visible:ring-teal-300"
        >
          {playing ? <Pause className="h-4 w-4 fill-current" aria-hidden="true" /> : <Play className="h-4 w-4 fill-current" aria-hidden="true" />}
          <span>{playing ? 'Pause' : 'Play'}</span>
        </button>

        {motion.setLoop && (
          <button
            type="button"
            role="switch"
            aria-checked={loop}
            aria-label="Loop playback"
            title="Loop playback"
            onClick={() => motion.setLoop!(!loop)}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors outline-none focus-visible:ring-2 focus-visible:ring-teal-300 ${loop ? 'bg-teal-400/20 text-teal-200 font-bold' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
          >
            <Repeat className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        {motion.setSpeed && (
          <button
            type="button"
            aria-label={`Playback speed: ${speedName(speed)}. Tap to cycle speed.`}
            title="Tap to cycle playback speed"
            onClick={cycleSpeed}
            className="flex h-11 min-w-[3.25rem] px-2 shrink-0 items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 active:bg-white/15 text-xs font-mono font-bold text-slate-200 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-teal-300"
          >
            <span>{speedName(speed)}</span>
          </button>
        )}
      </div>
    </div>

    {/* ROW 4 (RECESSED TUCKABLE DRAWER) + ALWAYS-VISIBLE STATUS STRIP */}
    {showSystemView && systemView && summary && (
      <>
        <div
          id={drawerId}
          inert={!sysViewOpen}
          className={`grid transition-[grid-template-rows,opacity,visibility] duration-200 ease-out motion-reduce:transition-none ${sysViewOpen ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0'}`}
        >
          <div className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-inset px-3.5 py-2 shadow-[inset_0_2px_5px_rgba(0,0,0,0.12)]">
              {/* System selector pill */}
              <div className="relative flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/10 bg-panel px-2.5 cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-300">
                <SystemIcon className={`h-3.5 w-3.5 shrink-0 ${summary.hasSelection ? 'text-teal-300' : 'text-slate-400'}`} aria-hidden="true" />
                <span className="truncate font-mono text-[11px] font-bold tracking-wide text-slate-100">
                  {summary.systemLabel}
                </span>
                <ChevronUp className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-400 pointer-events-none" aria-hidden="true" />
                <select
                  aria-label="Engine system"
                  value={selectValue}
                  onChange={(event) => handleSystemChange(event.target.value)}
                  className="absolute -inset-px cursor-pointer opacity-0"
                >
                  <option value="" className="bg-panel text-white">ALL SYSTEMS</option>
                  {summary.hasSelection && !summary.matchedGroup && (
                    <option value="__selection__" className="bg-panel text-white">{summary.systemLabel}</option>
                  )}
                  {systemGroups.map((group) => (
                    <option key={group.id} value={group.id} className="bg-panel text-white">
                      {group.label.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              {/* Display view type buttons: Highlight, X-ray, Isolate */}
              <div
                role="group"
                aria-label="Display view type"
                className="inline-flex shrink-0 items-center rounded-xl border border-white/10 bg-panel"
              >
                {(FOCUS_MODES as FocusMode[]).map((mode) => {
                  const Icon = VIEW_ICONS[mode];
                  const selected = summary.hasSelection && systemView.focusMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      disabled={!summary.hasSelection}
                      aria-pressed={selected}
                      aria-label={FOCUS_MODE_LABELS[mode]}
                      title={FOCUS_MODE_LABELS[mode]}
                      // The three views work like radio buttons: choosing the view already shown keeps it (choose() toggles it off).
                      onClick={() => { if (!selected) systemView.onChooseFocusMode(mode); }}
                      className={`flex h-11 w-11 items-center justify-center rounded-[0.7rem] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-teal-300 disabled:cursor-not-allowed disabled:opacity-40 ${
                        selected
                          ? 'bg-teal-400/20 text-teal-200 ring-1 ring-inset ring-teal-400/35'
                          : 'text-slate-400 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${selected ? 'text-teal-300' : ''}`} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Always-visible bottom status strip: a slim status line (36 px) whose Sys View / Tuck toggle is the only control.
            The toggle reaches 8 px up into the padding above it, so its tap area is the full 44 px without making the strip taller. */}
        <div className="flex h-9 w-full items-center justify-between gap-3 border-t border-white/10 pl-3.5 pr-1.5">
          <span className="flex min-w-0 flex-1 items-center gap-1.5 font-mono text-[11px]" data-testid="sys-view-status">
            <SystemIcon className={`h-3.5 w-3.5 shrink-0 ${summary.hasSelection ? 'text-teal-300' : 'text-slate-400'}`} aria-hidden="true" />
            <span className={`truncate tracking-wide ${summary.hasSelection ? 'font-bold text-slate-100' : 'font-semibold text-slate-400'}`}>
              {summary.systemLabel}
            </span>
            {summary.viewLabel && (
              <>
                <span className="shrink-0 text-slate-500" aria-hidden="true">·</span>
                <span className="shrink-0 text-slate-400">{summary.viewLabel}</span>
              </>
            )}
          </span>
          <button
            type="button"
            aria-expanded={sysViewOpen}
            aria-controls={drawerId}
            onClick={() => setSysViewOpen((open) => !open)}
            className="group relative -mt-2 flex h-11 min-w-11 shrink-0 items-end px-2 pb-2.5 text-[11px] font-semibold text-teal-300 outline-none"
          >
            <span className="flex items-center gap-1 rounded-md transition-opacity [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-80 group-active:opacity-65 group-focus-visible:ring-2 group-focus-visible:ring-teal-300 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-panel">
              <span>{sysViewOpen ? 'Tuck' : 'Sys View'}</span>
              <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none ${sysViewOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </span>
          </button>
        </div>
      </>
    )}
  </div>;
}

