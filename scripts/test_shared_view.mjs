// The view a "Share this view" link carries (src/viewer/core/shared-view.mjs, issue #153): its format, and how it is put back on a model.
import assert from 'node:assert/strict';
import test from 'node:test';
import { applySharedView, captureSharedView, formatSharedView, parseSharedView, skippedNotice } from '../src/viewer/core/shared-view.mjs';

const full = {
  parts: ['PistonBody', 'WristPin'], focus: 'xray', hidden: ['CylinderHead'], motion: 'exploded', progress: 37.5, playing: true,
  section: { axis: 'z', position: 55, flipped: true }, look: 'cad', camera: [0.65551, 0.79412, 1.728, -0.38724, -0.026565, 0.0055618],
};

test('a view survives the link, in a fixed order with readable commas', () => {
  const query = formatSharedView(full);
  assert.equal(query, 'v=1&part=PistonBody,WristPin&focus=xray&hide=CylinderHead&motion=exploded&at=37.5&play=1&cut=z&pos=55&flip=1&look=cad&cam=0.65551,0.79412,1.728,-0.38724,-0.026565,0.0055618');
  assert.deepEqual(parseSharedView(query), full);
  assert.deepEqual(parseSharedView(`?${query}`), full, 'a leading "?" is allowed');
});

test('a part id with a comma or percent sign round-trips', () => {
  const view = { parts: ['Bolt, M6', '100% steel'] };
  assert.deepEqual(parseSharedView(formatSharedView(view)).parts, view.parts);
});

test('the camera is kept to five significant digits', () => {
  assert.match(formatSharedView({ camera: [1234.56789, 0.000123456, 1, 2, 3, 4] }), /cam=1234.6,0.00012346,1,2,3,4$/);
});

test('malformed values are dropped, not errors', () => {
  const view = parseSharedView('v=1&focus=xray&at=abc&angle=&cut=w&pos=50&look=neon&cam=1,2,3&part=');
  assert.deepEqual(view, {}, 'a focus without parts, a bad number, an unknown axis or look, and a short camera all go');
  assert.deepEqual(parseSharedView('at=250&cut=x&pos=-5'), { progress: 100, section: { axis: 'x', position: 0 } }, 'out-of-range values are clamped');
  assert.deepEqual(parseSharedView('v=9&part=A&future=1'), { parts: ['A'] }, 'a later version gives what this one understands');
});

test('capture reads the snapshot, the selection and the camera', () => {
  const snapshot = { focusActive: true, focusMode: 'isolate', hiddenIds: ['H'], savedMotionId: 'exploded', motionProgress: 20, angle: 90, sectionEnabled: true, sectionAxis: 'y', sectionPosition: 30, sectionFlipped: false, appearance: 'toy' };
  const features = { savedMotions: {}, motion: {}, section: {}, appearance: {} };
  const camera = { position: { x: 1, y: 2, z: 3 }, target: { x: 0, y: 0, z: 0 } };
  assert.deepEqual(captureSharedView({ snapshot, features, selectedIds: ['A'], camera }), {
    parts: ['A'], focus: 'isolate', hidden: ['H'], motion: 'exploded', progress: 20, section: { axis: 'y', position: 30, flipped: false }, look: 'toy', camera: [1, 2, 3, 0, 0, 0],
  });
  // The cylinder's own crank cycle is placed by its angle and needs no motion name; a closed section and no selection say nothing.
  assert.deepEqual(captureSharedView({ snapshot: { savedMotionId: 'operating', motionProgress: 0, angle: 270, sectionEnabled: false, sectionAxis: 'x' }, features }), { angle: 270 });
});

/** A model with every feature, recording what was done to it. */
const fakeModel = ({ motions = ['exploded'], parts = ['A', 'B'], modes } = {}) => {
  const calls = [];
  const state = { savedMotionId: 'operating', sectionFlipped: true };
  const record = (name) => (...args) => calls.push([name, ...args]);
  const features = {
    appearance: { modes, setMode: record('look') },
    section: { setEnabled: record('cut'), setAxis: record('axis'), setPosition: record('pos'), flip: () => { state.sectionFlipped = !state.sectionFlipped; calls.push(['flip']); } },
    savedMotions: { items: motions.map((id) => ({ id })), select: (id) => { state.savedMotionId = id; calls.push(['motion', id]); }, setProgress: record('at') },
    motion: { setPlaying: record('play'), setAngle: record('angle') },
    components: { items: parts.map((id) => ({ id })), hide: record('hide') },
  };
  const selection = { replace: record('select') };
  return { calls, features, snapshot: () => state, selection, setCamera: record('camera') };
};

test('apply puts a view back in order, camera last', () => {
  const model = fakeModel({ modes: ['inspection', 'cad', 'toy'] });
  const skipped = applySharedView({ ...full, hidden: ['B'], parts: ['A'] }, model);
  assert.deepEqual(skipped, []);
  assert.deepEqual(model.calls, [
    ['look', 'cad'], ['cut', true], ['axis', 'z'], ['pos', 55], ['motion', 'exploded'], ['play', false], ['at', 37.5],
    ['hide', ['B']], ['select', ['A'], 'xray'], ['play', true], ['camera', full.camera],
  ], 'the section was already flipped, so it is not flipped again');
});

test('what the model no longer has is skipped and named, and the rest still applies', () => {
  const model = fakeModel({ motions: [], parts: ['A'] });
  const skipped = applySharedView({ parts: ['A', 'Gone', 'Also gone'], hidden: ['Gone'], motion: 'exploded', look: 'toy', camera: [1, 2, 3, 0, 0, 0] }, model);
  assert.deepEqual(skipped, ['the colours', 'the motion', '1 hidden part', '2 selected parts']);
  assert.deepEqual(model.calls, [['select', ['A'], undefined], ['camera', [1, 2, 3, 0, 0, 0]]]);
  assert.equal(skippedNotice(skipped), 'This model has changed since the link was made, so the colours, the motion, 1 hidden part and 2 selected parts could not be shown.');
  assert.equal(skippedNotice([]), '');
});

test('a feature that throws is reported and does not stop the others', () => {
  const model = fakeModel();
  model.features.section.setAxis = () => { throw new Error('boom'); };
  const error = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(applySharedView({ section: { axis: 'x' }, look: 'cad' }, model), ['the section cut']);
  } finally {
    console.error = error;
  }
  assert.deepEqual(model.calls[0], ['look', 'cad'], 'Inspection and Original CAD are offered when a model lists no modes');
});
