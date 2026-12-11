// A view of an Explore model that fits in a link (issue #153): which parts are selected and how they are drawn, which are hidden, the
// motion and the moment in it, the section cut, the colours and the camera. Pure helpers, so the format and the way a view is put back
// are tested without a browser; src/viewer/ExploreViewer.tsx connects them to the running viewer.
//
// The link carries the view as query parameters after the Explore route, for example
//   #/explore?model=lycoming-io320-b1a&v=1&part=Crankshaft&focus=xray&motion=operating&angle=270&cut=x&at=40&flip=0&cam=…
// v is the format's version. A part, motion or colour mode the model no longer has (it was re-released since the link was made) is left
// out, never an error: applySharedView returns what it could not apply, and the viewer says so.

export const SHARED_VIEW_VERSION = 1;

const FOCUS_MODES = ['highlight', 'xray', 'isolate'];
const AXES = ['x', 'y', 'z'];
const LOOKS = ['inspection', 'cad', 'toy'];

/** Parameters that belong to the view (the model is the route's own). */
export const SHARED_VIEW_KEYS = ['v', 'part', 'focus', 'hide', 'motion', 'at', 'angle', 'play', 'cut', 'pos', 'flip', 'look', 'cam'];

// Part ids are joined with commas; an id that itself holds a comma (none do today) is percent-encoded first so it survives the split.
const joinIds = (ids) => ids.map((id) => id.replace(/%/g, '%25').replace(/,/g, '%2C')).join(',');
const splitIds = (value) => (value ? value.split(',').map((id) => { try { return decodeURIComponent(id); } catch { return id; } }).filter(Boolean) : []);
const finite = (value) => (value !== null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : undefined);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
/** Enough digits for a camera at any model scale (millimetres or metres) without a long link. */
const short = (value) => Number(Number(value).toPrecision(5));

/**
 * @typedef {{
 *   parts?: string[], focus?: 'highlight' | 'xray' | 'isolate', hidden?: string[],
 *   motion?: string, progress?: number, angle?: number, playing?: boolean,
 *   section?: { axis: 'x' | 'y' | 'z', position?: number, flipped?: boolean },
 *   look?: 'inspection' | 'cad' | 'toy',
 *   camera?: [number, number, number, number, number, number],
 * }} SharedView
 */

/**
 * The view a link's parameters describe. Anything malformed is dropped; a link from a later version of the format still gives what this
 * version understands.
 * @param {URLSearchParams | string} input
 * @returns {SharedView}
 */
export function parseSharedView(input) {
  const params = typeof input === 'string' ? new URLSearchParams(input.replace(/^\?/, '')) : input;
  /** @type {SharedView} */
  const view = {};
  const parts = splitIds(params.get('part'));
  if (parts.length) view.parts = parts;
  const focus = params.get('focus');
  if (view.parts && FOCUS_MODES.includes(focus)) view.focus = focus;
  const hidden = splitIds(params.get('hide'));
  if (hidden.length) view.hidden = hidden;
  const motion = params.get('motion');
  if (motion) view.motion = motion;
  const progress = finite(params.get('at'));
  if (progress !== undefined) view.progress = clamp(progress, 0, 100);
  const angle = finite(params.get('angle'));
  if (angle !== undefined) view.angle = angle;
  if (params.get('play') === '1') view.playing = true;
  const axis = params.get('cut');
  if (AXES.includes(axis)) {
    view.section = { axis };
    const position = finite(params.get('pos'));
    if (position !== undefined) view.section.position = clamp(position, 0, 100);
    if (params.has('flip')) view.section.flipped = params.get('flip') === '1';
  }
  const look = params.get('look');
  if (LOOKS.includes(look)) view.look = look;
  const camera = (params.get('cam') || '').split(',').map(finite);
  if (camera.length === 6 && camera.every((value) => value !== undefined)) view.camera = camera;
  return view;
}

/**
 * The parameters for a view, in a fixed order so the same view always gives the same link.
 * @param {SharedView} view
 * @returns {string} without a leading "?"
 */
export function formatSharedView(view) {
  const params = new URLSearchParams();
  params.set('v', String(SHARED_VIEW_VERSION));
  if (view.parts?.length) {
    params.set('part', joinIds(view.parts));
    if (view.focus) params.set('focus', view.focus);
  }
  if (view.hidden?.length) params.set('hide', joinIds(view.hidden));
  if (view.motion) params.set('motion', view.motion);
  if (view.progress !== undefined) params.set('at', String(short(view.progress)));
  if (view.angle !== undefined) params.set('angle', String(short(view.angle)));
  if (view.playing) params.set('play', '1');
  if (view.section) {
    params.set('cut', view.section.axis);
    if (view.section.position !== undefined) params.set('pos', String(short(view.section.position)));
    if (view.section.flipped !== undefined) params.set('flip', view.section.flipped ? '1' : '0');
  }
  if (view.look) params.set('look', view.look);
  if (view.camera) params.set('cam', view.camera.map(short).join(','));
  // URLSearchParams writes a comma as %2C; a bare comma is legal in a query and keeps the link readable.
  return params.toString().replace(/%2C/g, ',');
}

/**
 * The view on screen now.
 * @param {{
 *   snapshot: import('../types').ViewerSnapshot,
 *   selectedIds?: string[],
 *   camera?: { position: { x: number, y: number, z: number }, target: { x: number, y: number, z: number } },
 *   features?: import('../types').ViewerFeatures,
 * }} state
 * @returns {SharedView}
 */
export function captureSharedView({ snapshot, selectedIds = [], camera, features }) {
  /** @type {SharedView} */
  const view = {};
  if (selectedIds.length) {
    view.parts = [...selectedIds];
    if (snapshot.focusActive && snapshot.focusMode) view.focus = snapshot.focusMode;
  }
  if (snapshot.hiddenIds?.length) view.hidden = [...snapshot.hiddenIds];
  // The cylinder's own crank cycle ("operating") is where every model starts, so only another motion is worth naming.
  if (features?.savedMotions && snapshot.savedMotionId && snapshot.savedMotionId !== 'operating') view.motion = snapshot.savedMotionId;
  // A saved motion is placed by its progress; the crank (and a cylinder's "operating" motion) by its angle.
  if (features?.savedMotions && snapshot.savedMotionId && snapshot.savedMotionId !== 'operating' && snapshot.motionProgress !== undefined) view.progress = snapshot.motionProgress;
  else if (features?.motion && snapshot.angle !== undefined) view.angle = snapshot.angle;
  if (snapshot.playing) view.playing = true;
  if (features?.section && snapshot.sectionEnabled && snapshot.sectionAxis) {
    view.section = { axis: snapshot.sectionAxis, position: snapshot.sectionPosition, flipped: snapshot.sectionFlipped };
  }
  if (features?.appearance && snapshot.appearance) view.look = snapshot.appearance;
  if (camera) {
    const { position: p, target: t } = camera;
    view.camera = [p.x, p.y, p.z, t.x, t.y, t.z];
  }
  return view;
}

/**
 * Put a shared view back on a loaded model. Order matters: colours and the cut first, then the motion (which moves parts), then hidden
 * and selected parts, and the camera last, since a selection may move it.
 * @param {SharedView} view
 * @param {{
 *   features: import('../types').ViewerFeatures,
 *   snapshot: () => import('../types').ViewerSnapshot,
 *   selection?: { replace: (ids: string[], mode?: 'highlight' | 'xray' | 'isolate') => void },
 *   setCamera?: (camera: [number, number, number, number, number, number]) => void,
 * }} target
 * @returns {string[]} what could not be applied, as short learner-facing names ("2 parts", "the motion"); empty when all of it was
 */
export function applySharedView(view, { features, snapshot, selection, setCamera }) {
  const skipped = [];
  // `apply` returns false when the model has no such thing (an expected skip); a throw is a real failure, and is logged.
  const run = (label, apply) => {
    try { if (apply() === false) skipped.push(label); } catch (error) { console.error(error); skipped.push(label); }
  };

  if (view.look) run('the colours', () => {
    const modes = features.appearance?.modes ?? (features.appearance ? ['inspection', 'cad'] : []);
    if (!modes.includes(view.look)) return false;
    features.appearance.setMode(view.look);
  });

  if (view.section) run('the section cut', () => {
    const section = features.section;
    if (!section) return false;
    section.setEnabled(true);
    section.setAxis(view.section.axis);
    if (view.section.position !== undefined) section.setPosition(view.section.position);
    if (view.section.flipped !== undefined && Boolean(snapshot().sectionFlipped) !== view.section.flipped) section.flip();
  });

  if (view.motion) run('the motion', () => {
    if (snapshot().savedMotionId === view.motion) return;
    const saved = features.savedMotions;
    if (!saved?.items.some((item) => item.id === view.motion)) return false;
    saved.select(view.motion);
  });
  if (view.progress !== undefined) run('the moment in the motion', () => {
    if (!features.savedMotions) return false;
    features.motion?.setPlaying(false);
    features.savedMotions.setProgress(view.progress);
  });
  if (view.angle !== undefined) run('the crank angle', () => {
    if (!features.motion) return false;
    features.motion.setPlaying(false);
    features.motion.setAngle(view.angle);
  });

  const known = new Set(features.components?.items.map((item) => item.id) ?? []);
  const missing = (ids) => ids.filter((id) => !known.has(id)).length;
  if (view.hidden?.length) {
    const lost = missing(view.hidden);
    if (lost) skipped.push(lost === 1 ? '1 hidden part' : `${lost} hidden parts`);
    const ids = view.hidden.filter((id) => known.has(id));
    if (ids.length) run('the hidden parts', () => {
      if (!features.components?.hide) return false;
      features.components.hide(ids);
    });
  }
  if (view.parts?.length) {
    const lost = missing(view.parts);
    if (lost) skipped.push(lost === 1 ? '1 selected part' : `${lost} selected parts`);
    const ids = view.parts.filter((id) => known.has(id));
    if (ids.length) run('the selected parts', () => {
      if (!selection) return false;
      selection.replace(ids, view.focus);
    });
  }

  if (view.playing) run('the playback', () => features.motion?.setPlaying(true));
  if (view.camera && setCamera) run('the camera', () => setCamera(view.camera));
  return skipped;
}

/** One sentence for what applySharedView could not put back, or '' when it put back everything. */
export function skippedNotice(skipped) {
  if (!skipped.length) return '';
  const list = skipped.length === 1 ? skipped[0] : `${skipped.slice(0, -1).join(', ')} and ${skipped.at(-1)}`;
  return `This model has changed since the link was made, so ${list} could not be shown.`;
}
