import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { cylinderOttoAngle, multiCylinderSpec, ottoStrokeOf } from '../src/viewer/engineering/multi-cylinder-cycle.mjs';
import { crankAngleForMotion } from '../src/viewer/core/animated-study-motion.mjs';

// The cycle overlay draws each cylinder's stroke from its declaration (src/viewer/engineering/engine-declarations.mjs): the firing order and
// where cylinder 1 is in its cycle at 0 %. For a baked study the pistons and valves are moved by the clip in the file, so the two can drift
// apart when the model is baked again. This test reopens the baked GLB and measures the clip: a piston's TDC is where it comes nearest its
// head, and of its two TDCs in the 720° clip the firing one is where both valves are shut. It then checks that the declaration puts every
// cylinder at the stroke the clip shows, and that each valve's peak lift falls in its own stroke (so intake and exhaust are not swapped).
// The models are restored from Drive (scripts/fetch_drive_assets.py); without them the test is skipped, and CI always has them.

const ENGINES = ['lycoming-io320-b1a', 'lycoming-o320-d2j'];
const SAMPLES = 720; // one sample per crank degree
const SHUT_MM = 0.5; // a valve within this of its seat counts as shut
const TOLERANCE_DEG = 2;

const registry = JSON.parse(fs.readFileSync('src/data/models.json', 'utf8'));
const local = (url) => `web/${url.replace(/^\.\//, '').split('?')[0]}`;
const wrap720 = (deg) => ((deg % 720) + 720) % 720;
const apart = (a, b) => Math.min(wrap720(a - b), wrap720(b - a));

/** A track's value at `time`, read between its keyframes as the viewer plays it (a cubic spline is read through its values only). */
function sampler(channel) {
  const s = channel.getSampler();
  const times = s.getInput().getArray();
  const output = s.getOutput().getArray();
  const width = channel.getTargetPath() === 'rotation' ? 4 : 3;
  const cubic = s.getInterpolation() === 'CUBICSPLINE';
  const value = (k) => Array.from(output.slice((cubic ? 3 * k + 1 : k) * width, (cubic ? 3 * k + 1 : k) * width + width));
  return (time) => {
    const k = times.findIndex((t) => t >= time);
    if (k === 0) return value(0);
    if (k < 0) return value(times.length - 1);
    if (s.getInterpolation() === 'STEP') return value(k - 1);
    const a = (time - times[k - 1]) / (times[k] - times[k - 1]);
    const [p, q] = [value(k - 1), value(k)];
    return p.map((v, i) => v + (q[i] - v) * a);
  };
}

const centre = (node) => { const { min, max } = getBounds(node); return min.map((v, i) => (v + max[i]) / 2); };
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The position a valve holds for most of the cycle: its seat. */
function seatOf(positions) {
  let best = positions[0];
  let most = 0;
  for (const a of positions) {
    const count = positions.filter((b) => distance(a, b) < 1e-4).length;
    if (count > most) [best, most] = [a, count];
  }
  return best;
}

/** For one cylinder: the crank angles of its two TDCs and the valve lifts there, and where each valve lifts most. */
function measureCylinder(nodes, clip, duration, cylinder) {
  const track = (id) => {
    const channel = clip.listChannels().find((c) => c.getTargetPath() === 'translation' && (c.getTargetNode()?.getExtras()?.cad_part_id ?? c.getTargetNode()?.getName()) === id);
    assert.ok(channel, `${id} has a translation track in ${clip.getName()}`);
    assert.equal(channel.getTargetNode().getParentNode(), null, `${id} hangs from the scene, so its track is in world space`);
    return sampler(channel);
  };
  const piston = track(cylinder.pistonId);
  const valves = { intake: track(cylinder.intakeValveId), exhaust: track(cylinder.exhaustValveId) };
  const crankAt = (k) => k * 720 / SAMPLES;
  const timeAt = (k) => duration * k / SAMPLES;

  // The bore points from the piston toward its head.
  const head = centre(nodes.get(cylinder.headId));
  const from = centre(nodes.get(cylinder.pistonId));
  const bore = head.map((v, i) => v - from[i]).map((v, _, all) => v / Math.hypot(...all));
  const reach = Array.from({ length: SAMPLES }, (_, k) => piston(timeAt(k)).reduce((sum, v, i) => sum + v * bore[i], 0));
  const tdcs = reach.flatMap((r, k) => (r >= reach[(k + SAMPLES - 1) % SAMPLES] && r > reach[(k + 1) % SAMPLES] ? [k] : []));

  const lifts = Object.fromEntries(Object.entries(valves).map(([name, at]) => {
    const positions = Array.from({ length: SAMPLES }, (_, k) => at(timeAt(k)));
    const seat = seatOf(positions);
    return [name, positions.map((p) => distance(p, seat) * 1000)];
  }));
  const peak = (lift) => crankAt(lift.indexOf(Math.max(...lift)));
  return {
    tdcs: tdcs.map((k) => ({ crank: crankAt(k), intakeMm: lifts.intake[k], exhaustMm: lifts.exhaust[k] })),
    intakePeak: peak(lifts.intake),
    exhaustPeak: peak(lifts.exhaust),
  };
}

for (const id of ENGINES) {
  test(`${id}: the cycle overlay puts every cylinder at the stroke the baked operating clip shows`, async (context) => {
    const model = registry.find((entry) => entry.id === id);
    assert.ok(model, `${id} is registered`);
    const file = local(model.sources[0].localUrl);
    if (!fs.existsSync(file)) return context.skip(`${file} is not restored`);
    const contract = JSON.parse(fs.readFileSync(local(model.contractUrl), 'utf8'));
    const spec = multiCylinderSpec(id, contract);
    assert.ok(spec, `${id} declares a cycle overlay`);
    const motion = contract.motions.find((m) => crankAngleForMotion(m, 0) !== undefined);
    assert.ok(motion, `${id} has a 720° operating motion`);
    assert.equal(crankAngleForMotion(motion, 100), 720, 'the whole clip is one 720° cycle');

    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const document = await io.readBinary(new Uint8Array(zlib.gunzipSync(fs.readFileSync(file))));
    const root = document.getRoot();
    const nodes = new Map(root.listNodes().map((node) => [node.getExtras()?.cad_part_id ?? node.getName(), node]));
    const clip = root.listAnimations().find((animation) => animation.getName() === motion.id);
    assert.ok(clip, `the GLB has the clip ${motion.id}`);
    const duration = Math.max(...clip.listSamplers().map((s) => s.getInput().getArray().at(-1)));

    const firingAt = {};
    for (const cylinder of spec.cylinders) {
      const measured = measureCylinder(nodes, clip, duration, cylinder);
      const where = `${id} cylinder ${cylinder.id}`;
      assert.equal(measured.tdcs.length, 2, `${where}: two TDCs in a 720° clip (${JSON.stringify(measured.tdcs)})`);
      const [firing, overlap] = [...measured.tdcs].sort((a, b) => (a.intakeMm + a.exhaustMm) - (b.intakeMm + b.exhaustMm));
      assert.ok(firing.intakeMm < SHUT_MM && firing.exhaustMm < SHUT_MM, `${where}: both valves shut at one TDC (${JSON.stringify(firing)})`);
      assert.ok(overlap.intakeMm + overlap.exhaustMm > SHUT_MM, `${where}: the other TDC is the valve overlap (${JSON.stringify(overlap)})`);

      // The clip says the cylinder is at 360° (firing TDC) at `firing.crank`, so at 0 % it is 360° - that.
      const measuredAt0 = wrap720(360 - firing.crank);
      const declaredAt0 = cylinderOttoAngle(0, spec, cylinder.id);
      assert.ok(apart(measuredAt0, declaredAt0) <= TOLERANCE_DEG,
        `${where}: at 0 % the clip shows ${measuredAt0}° (${ottoStrokeOf(measuredAt0)}), the overlay declares ${declaredAt0}° (${ottoStrokeOf(declaredAt0)})`);
      assert.equal(ottoStrokeOf(measured.intakePeak + measuredAt0), 'intake', `${where}: the intake valve lifts most in the intake stroke`);
      assert.equal(ottoStrokeOf(measured.exhaustPeak + measuredAt0), 'exhaust', `${where}: the exhaust valve lifts most in the exhaust stroke`);
      firingAt[cylinder.id] = firing.crank;
    }
    const order = Object.keys(firingAt).sort((a, b) => firingAt[a] - firingAt[b]);
    const fromFirst = [...order.slice(order.indexOf(spec.firingOrder[0])), ...order.slice(0, order.indexOf(spec.firingOrder[0]))];
    assert.deepEqual(fromFirst, spec.firingOrder, `${id}: the clip fires ${fromFirst.join('-')}`);
  });
}
