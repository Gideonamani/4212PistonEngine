// Builds the part catalogue of a static model (web/<id>-parts.json) from the exported node names of its GLB.
//
//   node scripts/build_part_catalogue.mjs                 # every model listed in RULES below
//   node scripts/build_part_catalogue.mjs lycoming-io320-b1a
//   node scripts/build_part_catalogue.mjs --check         # exit 1 if a committed catalogue is not what the model file would give
//
// The model file is read from web/ (restore it first with scripts/fetch_drive_assets.py). The catalogue lists every mesh-bearing node: its id
// is the exported name, its label and group are generated from that name by the rules here. Nothing is invented: the description says only
// which group a part was put in and what the file calls it. Groups are a reading aid, not an engineering breakdown: change the rules here and
// regenerate if a grouping is wrong. A model's `partCatalogueUrl` in src/data/models.json must be "./<id>-parts.json?v=<first 12 hex digits of
// the catalogue's SHA-256>": generating rewrites that token for you, and --check fails when it is out of step.

import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { buildCatalogue, humanLabel, meshNodeNames } from '../src/viewer/core/static-parts.mjs';

const here = (path) => new URL(path, import.meta.url);

const ENGINE_GROUPS = [
  { id: 'crankcase', label: 'Crankcase and crankshaft' },
  { id: 'cylinder-1', label: 'Cylinder 1' },
  { id: 'cylinder-2', label: 'Cylinder 2' },
  { id: 'cylinder-3', label: 'Cylinder 3' },
  { id: 'cylinder-4', label: 'Cylinder 4' },
  { id: 'sump', label: 'Oil sump and filter' },
  { id: 'accessory-housing', label: 'Accessory housing and oil pump' },
  { id: 'ignition', label: 'Ignition' },
  { id: 'fuel-induction', label: 'Fuel and induction' },
  { id: 'governor-vacuum', label: 'Governor and vacuum pump' },
  { id: 'starter-charging', label: 'Starter and charging' },
  { id: 'other', label: 'Other parts' },
];

// Ordered: the first rule that matches decides. The names mix part numbers and words, so the rules read both. "Shared_package_" marks
// parts the O-320-D2J study shares with the IO-320 and is ignored when grouping.
const ENGINE_RULES = [
  [/^Cylinder (\d) ·/, (m) => `cylinder-${m[1]}`],
  [/^(Crankcase_|crankshaft|prop_bushing)/i, 'crankcase'],
  [/^(74414|72566|MZ_|Delco_|generator_belt|C172P_)/i, 'starter-charging'],
  [/^(magneto_|REM38E|Ignition_lead|Harness_lead|Slick_)/i, 'ignition'],
  [/^(78528|61174|Oil_pump|76112|73818|breather)/i, 'accessory-housing'],
  [/^(74513|LW-13353|69602|70484|LW-12545|STD-111|STD-551|oil_filter|engine_oil_filter|LW-10828)/i, 'sump'],
  [/^(F_6_3A|Airborne_)/i, 'governor-vacuum'],
  [/^(RSA_|servo_|HiP_|fuel_pump|divider_|2524232|Induction_|D2J_induction|10-5217|Carburetor)/i, 'fuel-induction'],
];

const engineClassify = (name) => {
  const plain = name.replace(/^Shared_package_/, '');
  for (const [pattern, group] of ENGINE_RULES) {
    const match = pattern.exec(plain);
    if (match) return typeof group === 'function' ? group(match) : group;
  }
  return 'other';
};

export const RULES = {
  'lycoming-io320-b1a': { evidence: 'reconstructed', groups: ENGINE_GROUPS, classify: engineClassify, input: 'lycoming-io320-b1a.glb.gz', registered: false },
  'lycoming-o320-d2j': { evidence: 'reconstructed', groups: ENGINE_GROUPS, classify: engineClassify, input: 'lycoming-o320-d2j.glb.gz', registered: false },
  // The S-20 names are "pc303_<callout>_<part>_<instance>": the callout is the item number in the Lycoming PC-303 parts catalog figure.
  'bendix-s20-magneto': {
    evidence: 'reconstructed',
    groups: [{ id: 'whole', label: 'Whole parts' }, { id: 'cut', label: 'Cut-through parts' }],
    classify: (name) => (name.includes('_section') ? 'cut' : 'whole'),
    label: (name) => {
      const last = name.split('/').pop() ?? name;
      const match = /^pc303_(\d+)_(.+)$/.exec(last);
      return match ? `${humanLabel(match[2])} (PC-303 item ${Number(match[1])})` : humanLabel(name);
    },
  },
};

/** The file a catalogue is generated from: the rules' own `input` (a static export that is no longer the registered model), else the model's source. */
export function inputFile(model) {
  const input = RULES[model.id]?.input;
  if (input) return { name: input, compressed: input.endsWith('.gz') };
  const source = model.sources?.[0];
  if (!source?.localUrl) throw Error(`${model.id} has no local source`);
  return { name: source.localUrl.replace(/^\.\//, '').split('?')[0], compressed: Boolean(source.compressed) };
}

export function decodedModel(model) {
  const { name, compressed } = inputFile(model);
  const file = here(`../web/${name}`);
  if (!fs.existsSync(file)) throw Error(`${file.pathname} is missing: restore the models first (python scripts/fetch_drive_assets.py)`);
  const bytes = fs.readFileSync(file);
  return compressed ? zlib.gunzipSync(bytes) : bytes;
}

function gltfJson(glb) {
  if (glb.toString('ascii', 0, 4) !== 'glTF') throw Error('not a GLB file');
  const length = glb.readUInt32LE(12);
  return JSON.parse(glb.toString('utf8', 20, 20 + length));
}

export function catalogueFor(model) {
  const rules = RULES[model.id];
  if (!rules) throw Error(`no catalogue rules for ${model.id}; add them to RULES in scripts/build_part_catalogue.mjs`);
  const glb = decodedModel(model);
  const json = gltfJson(glb);
  const unnamed = (json.nodes ?? []).filter((node) => node.mesh !== undefined && !node.name).length;
  if (unnamed) throw Error(`${model.id}: ${unnamed} mesh node(s) have no name, so they cannot be told apart`);
  return buildCatalogue({
    model: model.id,
    assetSha256: crypto.createHash('sha256').update(glb).digest('hex'),
    evidence: rules.evidence,
    names: meshNodeNames(json),
    groups: rules.groups,
    classify: rules.classify,
    label: rules.label,
  });
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const wanted = args.filter((arg) => !arg.startsWith('--'));
  const registry = JSON.parse(fs.readFileSync(here('../src/data/models.json'), 'utf8'));
  const models = registry.filter((model) => (wanted.length ? wanted.includes(model.id) : model.id in RULES));
  if (wanted.length && models.length !== wanted.length) throw Error(`unknown model id in: ${wanted.join(', ')}`);
  let stale = 0;
  for (const model of models) {
    const text = `${JSON.stringify(catalogueFor(model), null, 2)}\n`;
    const file = here(`../web/${model.id}-parts.json`);
    const sha = crypto.createHash('sha256').update(text).digest('hex');
    const counts = JSON.parse(text).groups.map((group) => `${group.label}: ${JSON.parse(text).parts.filter((part) => part.group === group.id).length}`);
    const registryUrl = `./${model.id}-parts.json?v=${sha.slice(0, 12)}`;
    const registered = RULES[model.id].registered !== false;
    if (check) {
      const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text && (!registered || model.partCatalogueUrl === registryUrl);
      console.log(`${same ? 'current ' : 'STALE   '} ${model.id}`);
      stale += same ? 0 : 1;
    } else {
      fs.writeFileSync(file, text);
      // Only the ?v= token of this model's partCatalogueUrl changes, so the registry file's formatting is left alone.
      const registryFile = here('../src/data/models.json');
      const before = fs.readFileSync(registryFile, 'utf8');
      const pattern = new RegExp(`("partCatalogueUrl": "\\./${model.id}-parts\\.json\\?v=)[0-9a-f]{12}`);
      if (!registered) { /* a baker input: not in the registry, nothing to rewrite there */ }
      else if (!pattern.test(before)) console.warn(`  note: ${model.id} has no partCatalogueUrl in src/data/models.json yet; add "partCatalogueUrl": "${registryUrl}"`);
      else fs.writeFileSync(registryFile, before.replace(pattern, `$1${sha.slice(0, 12)}`));
      console.log(`${model.id}: ${JSON.parse(text).parts.length} parts -> web/${model.id}-parts.json` + (registered ? ` (partCatalogueUrl ?v=${sha.slice(0, 12)})` : ' (baker input, not registered)'));
      console.log(`  ${counts.join('; ')}`);
    }
  }
  if (stale) { console.error(`${stale} catalogue(s) are stale: run node scripts/build_part_catalogue.mjs`); process.exit(1); }
}
