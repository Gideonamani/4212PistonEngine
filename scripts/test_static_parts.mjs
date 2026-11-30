import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import { RULES, catalogueFor, inputFile } from './build_part_catalogue.mjs';
import { STATIC_PARTS_SCHEMA, buildCatalogue, catalogueProblems, humanLabel, meshNodeNames } from '../src/viewer/core/static-parts.mjs';

// A static model's part catalogue: how a learner-readable list of parts is read off the node names of a GLB, and how a catalogue that no
// longer matches its file is caught.

const registry = JSON.parse(fs.readFileSync(new URL('../src/data/models.json', import.meta.url), 'utf8'));
const GROUPS = [{ id: 'a', label: 'Group A' }, { id: 'b', label: 'Group B' }, { id: 'unused', label: 'Never used' }];
const sha = 'a'.repeat(64);

test('a label is read off the exported name: last path segment, no duplicate suffix, spaces, first letter up', () => {
  assert.equal(humanLabel('Crankcase_Left_Half_72081'), 'Crankcase Left Half 72081');
  assert.equal(humanLabel('Cylinder 1 · Piston'), 'Cylinder 1 · Piston');
  assert.equal(humanLabel('assembly/bolt_cap.002'), 'Bolt cap');
  assert.equal(humanLabel('__x__'), 'X');
  assert.equal(humanLabel('___'), '___', 'a name with nothing to read keeps its own text');
});

test('only mesh-bearing, named nodes are parts, in document order', () => {
  const json = { nodes: [{ name: 'root', children: [1, 2] }, { name: 'one', mesh: 0 }, { mesh: 1 }, { name: 'two', mesh: 2 }] };
  assert.deepEqual(meshNodeNames(json), ['one', 'two']);
  assert.deepEqual(meshNodeNames({}), []);
});

test('a catalogue keeps every part, uses the exported name as id, and drops groups nobody is in', () => {
  const catalogue = buildCatalogue({ model: 'm', assetSha256: sha, evidence: 'reconstructed', names: ['x_one', 'y_two'], groups: GROUPS, classify: (n) => (n.startsWith('x') ? 'a' : 'b') });
  assert.equal(catalogue.schema, STATIC_PARTS_SCHEMA);
  assert.deepEqual(catalogue.groups.map((g) => g.id), ['a', 'b']);
  assert.deepEqual(catalogue.parts.map((p) => [p.id, p.label, p.group]), [['x_one', 'X one', 'a'], ['y_two', 'Y two', 'b']]);
  assert.match(catalogue.parts[0].description, /Group A\. Name in the model file: x_one\./);
  assert.deepEqual(catalogueProblems(catalogue, ['x_one', 'y_two']), []);
});

test('parts that would read the same are numbered in file order, and the rest keep their plain label', () => {
  const catalogue = buildCatalogue({ model: 'm', assetSha256: sha, evidence: 'reconstructed', names: ['bushing', 'bolt', 'bushing.001', 'bushing.002'], groups: GROUPS, classify: () => 'a' });
  assert.deepEqual(catalogue.parts.map((p) => p.label), ['Bushing (1 of 3)', 'Bolt', 'Bushing (2 of 3)', 'Bushing (3 of 3)']);
  assert.deepEqual(catalogue.parts.map((p) => p.id), ['bushing', 'bolt', 'bushing.001', 'bushing.002'], 'ids stay the exported names');
});

test('a classifier that names a group the rules do not declare fails at build time', () => {
  assert.throws(() => buildCatalogue({ model: 'm', assetSha256: sha, evidence: 'reconstructed', names: ['x'], groups: GROUPS, classify: () => 'typo' }), /unknown group "typo"/);
});

test('a catalogue that no longer matches its model, or is malformed, is reported in words', () => {
  const good = buildCatalogue({ model: 'm', assetSha256: sha, evidence: 'reconstructed', names: ['one', 'two'], groups: GROUPS, classify: () => 'a' });
  assert.deepEqual(catalogueProblems(good, ['one', 'two']), []);
  assert.match(catalogueProblems(good, ['one']).join('\n'), /1 catalogue part\(s\) are not in the model, e\.g\. "two"/);
  assert.match(catalogueProblems(good, ['one', 'two', 'three']).join('\n'), /1 model part\(s\) are not in the catalogue, e\.g\. "three"/);
  assert.match(catalogueProblems({ ...good, schema: 'old' }, undefined).join(), /schema must be/);
  assert.match(catalogueProblems({ ...good, asset_sha256: 'nope' }, undefined).join(), /asset_sha256/);
  assert.match(catalogueProblems({ ...good, parts: [] }, undefined).join('\n'), /at least one part/);
  assert.match(catalogueProblems({ ...good, parts: [good.parts[0], good.parts[0]] }, undefined).join('\n'), /part ids must be unique/);
  assert.match(catalogueProblems({ ...good, parts: [{ ...good.parts[0], group: 'zz' }, good.parts[1]] }, undefined).join('\n'), /unknown group "zz"/);
  assert.match(catalogueProblems({ ...good, parts: [{ ...good.parts[0], label: '' }, good.parts[1]] }, undefined).join('\n'), /needs a label and a description/);
  assert.match(catalogueProblems({ ...good, groups: [...good.groups, { id: 'empty', label: 'Empty' }] }, undefined).join('\n'), /group "empty" has no parts/);
  assert.match(catalogueProblems({ ...good, groups: [good.groups[0], good.groups[0]] }, undefined).join('\n'), /group ids must be unique/);
  assert.deepEqual(catalogueProblems(null, undefined), [`schema must be ${STATIC_PARTS_SCHEMA}`]);
});

function decodedGlb(model) {
  const { name, compressed } = inputFile(model);
  const file = new URL(`../web/${name}`, import.meta.url);
  if (!fs.existsSync(file)) return undefined;
  const bytes = fs.readFileSync(file);
  return compressed ? zlib.gunzipSync(bytes) : bytes;
}

// Every catalogue the rules produce: the static S-20 (registered) and the two engines (no longer static in the app, but the input of the
// Lycoming baker, which refuses a catalogue whose hash is not the static GLB's).
for (const model of registry.filter((entry) => entry.id in RULES)) {
  test(`${model.id}: the committed catalogue is what its model file gives, and every group and label is sound`, () => {
    const committed = JSON.parse(fs.readFileSync(new URL(`../web/${model.id}-parts.json`, import.meta.url), 'utf8'));
    assert.deepEqual(catalogueProblems(committed, undefined), []);
    const labels = committed.parts.map((part) => part.label);
    assert.equal(new Set(labels).size, labels.length, 'two parts must never read the same in the list: add the part number or tell them apart in the label rule');
    const glb = decodedGlb(model);
    if (!glb) return; // the model files are restored from Drive by scripts/fetch_drive_assets.py; CI always has them
    assert.equal(committed.asset_sha256, crypto.createHash('sha256').update(glb).digest('hex'), 'the catalogue belongs to a different file than the one in web/: regenerate it');
    assert.deepEqual(committed, catalogueFor(model), 'regenerate with node scripts/build_part_catalogue.mjs');
  });
}

test('only the S-20 is a registered static model with a catalogue; the two engines are baker inputs', () => {
  assert.deepEqual(registry.filter((model) => model.partCatalogueUrl).map((model) => model.id), ['bendix-s20-magneto']);
  assert.deepEqual(Object.keys(RULES).sort(), ['bendix-s20-magneto', 'lycoming-io320-b1a', 'lycoming-o320-d2j']);
  for (const id of ['lycoming-io320-b1a', 'lycoming-o320-d2j']) {
    assert.equal(RULES[id].registered, false, `${id} is baked into an animated study now`);
    assert.equal(registry.find((model) => model.id === id).adapter, 'animated-study');
  }
});
