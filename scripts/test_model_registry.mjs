import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
const registry=JSON.parse(fs.readFileSync(new URL('../src/data/models.json',import.meta.url),'utf8'));

assert.deepEqual(registry.map(model=>model.id),['cylinder','gtsio520-h-v5-teaching-engine','gtsio520-h-r10-mechanism-study','wright-1903-engine','wright-1903-reconstruction','langley-manly-balzer-1903','gnome-monosoupape-1913','merlin-iii-operating-study-4','hydraulic-tappet','oil-pump','accessory-drives','diesel-cylinder','two-stroke-cylinder','lycoming-io320-b1a','lycoming-o320-d2j','bendix-s20-magneto']);
assert.deepEqual(registry.map(model=>model.adapter),['operating-cylinder','full-engine','animated-study','static-gltf','animated-study','animated-study','animated-study','animated-study','animated-study','animated-study','animated-study','operating-cylinder','operating-cylinder','animated-study','animated-study','static-gltf']);
assert.equal(new Set(registry.map(model=>model.id)).size,registry.length,'model ids must be unique');
assert.ok(registry.every(model=>model.label&&model.shortLabel&&model.summary));
assert.ok(registry.every(model=>!('imageType' in model)),'card pictures come from previewUrl, not a guessed illustration type');
// The gallery tile and the viewer's controls panel say only this much; the full name stays the picker's key.
assert.ok(registry.every(model=>!('eyebrow' in model)&&!('description' in model)&&!('badges' in model)),'the gallery no longer prints an eyebrow, a description or badges');
assert.ok(registry.every(model=>model.shortLabel.length<=30&&model.shortLabel.length<model.label.length+10),'a short label has to fit a two-line tile title');
assert.equal(new Set(registry.map(model=>model.shortLabel)).size,registry.length,'short labels must be unique');
assert.ok(registry.every(model=>model.summary.length>=60&&model.summary.length<=130),'a summary is one or two short sentences (about 110 characters)');
assert.ok(registry.every(model=>/[.]$/.test(model.summary)),'a summary ends in a full stop');

// Capabilities: the five icons, in a fixed order, at most one each, each carrying the note its tooltip shows.
const KINDS=['animated','exploded','section','parts','tour'];
for (const model of registry) {
  // A static reference with no hotspots has no feature to claim: it has no catalogue for "parts", no section, no motion and no tour. Every
  // other adapter must claim at least one. Each icon is a claim the model keeps, so an honest empty list beats an invented one.
  const minimum=model.adapter==='static-gltf'&&!(Array.isArray(model.hotspots)&&model.hotspots.length>0)?0:1;
  assert.ok(Array.isArray(model.capabilities)&&model.capabilities.length>=minimum&&model.capabilities.length<=5,`${model.id}: ${minimum===0?'at most five':'one to five'} capabilities`);
  const kinds=model.capabilities.map(item=>item.kind);
  assert.ok(kinds.every(kind=>KINDS.includes(kind)),`${model.id}: unknown capability kind in ${kinds}`);
  assert.deepEqual(kinds,KINDS.filter(kind=>kinds.includes(kind)),`${model.id}: capabilities must be unique and in the fixed order`);
  assert.ok(model.capabilities.every(item=>typeof item.note==='string'&&item.note.length>=6&&item.note.length<=40),`${model.id}: a capability note is a short phrase`);
}
// Claims the registry can check against the model's own data: a tour needs hotspots, and only the scan has them.
for (const model of registry) {
  const claimsTour=model.capabilities.some(item=>item.kind==='tour');
  assert.equal(claimsTour,Array.isArray(model.hotspots)&&model.hotspots.length>0,`${model.id}: the guided-tour icon must match its hotspots`);
  if (claimsTour) assert.match(model.capabilities.find(item=>item.kind==='tour').note,new RegExp(`^${model.hotspots.length} `),`${model.id}: the tour note counts the real hotspots`);
}

// A static model can claim `parts` only with a catalogue of tappable parts, generated from its file (scripts/build_part_catalogue.mjs);
// the catalogue is pinned to the file by hash and to the registry by the ?v= token, and the note on the icon counts its real parts.
for (const model of registry) {
  const claimsParts=model.capabilities.some(item=>item.kind==='parts');
  if (model.partCatalogueUrl) {
    assert.equal(model.adapter,'static-gltf',`${model.id}: only a static model carries a part catalogue (the other adapters have contracts)`);
    assert.ok(claimsParts,`${model.id}: a model with a part catalogue claims the parts icon`);
  } else if (model.adapter==='static-gltf') {
    assert.ok(!claimsParts,`${model.id}: a static model claims "parts" only with a partCatalogueUrl`);
  }
  if (!model.partCatalogueUrl) continue;
  const match=/^\.\/([a-z0-9-]+-parts\.json)\?v=([0-9a-f]{12})$/.exec(model.partCatalogueUrl);
  assert.ok(match,`${model.id}: partCatalogueUrl is ./<name>-parts.json?v=<12 hex digits>`);
  const text=fs.readFileSync(new URL(`../web/${match[1]}`,import.meta.url),'utf8');
  assert.equal(crypto.createHash('sha256').update(text).digest('hex').slice(0,12),match[2],`${model.id}: the ?v= token must be the catalogue's hash (node scripts/build_part_catalogue.mjs rewrites it)`);
  const catalogue=JSON.parse(text);
  assert.equal(catalogue.model,model.id,`${model.id}: the catalogue names its own model`);
  assert.equal(catalogue.parts.length,Number(/^(\d+) named parts$/.exec(model.capabilities.find(item=>item.kind==='parts').note)?.[1]),`${model.id}: the parts note counts the catalogue`);
}

// The two Lycoming engines are baked animated studies (scripts/bake_web_motion.py in lycoming-io320-ttc): a GLB with its clips inside, and a
// contract that lists them and is bound to that exact GLB by its SHA-256. The ?v= tokens are the first 12 digits of that hash, as for the
// other studies, so a replaced file cannot keep the cached contract of the old one.
for (const id of ['lycoming-io320-b1a','lycoming-o320-d2j']) {
  const model=registry.find(entry=>entry.id===id);
  assert.equal(model.adapter,'animated-study',`${id} is a baked study`);
  const token=/^\.\/([a-z0-9-]+)\.glb\.gz\?v=([0-9a-f]{12})$/.exec(model.sources[0].localUrl);
  assert.ok(token,`${id}: the source is ./<name>.glb.gz?v=<12 hex digits>`);
  const contractToken=/^\.\/([a-z0-9-]+-contract\.json)\?v=([0-9a-f]{12})$/.exec(model.contractUrl);
  assert.ok(contractToken,`${id}: the contract is ./<name>-contract.json?v=<12 hex digits>`);
  assert.equal(contractToken[2],token[2],`${id}: the contract and the GLB carry the same hash token`);
  const contract=JSON.parse(fs.readFileSync(new URL(`../web/${contractToken[1]}`,import.meta.url),'utf8'));
  assert.equal(contract.schema,'4212.animated-study/v1');
  assert.equal(contract.model,id);
  assert.ok(contract.asset_sha256.startsWith(token[2]),`${id}: asset_sha256 starts with the ?v= token`);
  const motionIds=contract.motions.map(motion=>motion.id);
  for (const role of [/operat|cycle/i,/explod/i,/reassembl/i]) assert.ok(motionIds.some(motionId=>role.test(motionId)),`${id}: a motion matching ${role}`);
  assert.ok(contract.motions.every(motion=>motion.stages.length>=1),`${id}: every motion has a stage`);
  for (const key of ['exploded','reassembly']) assert.ok(contract.motions.find(motion=>motion.id===key).stages.length>=3,`${id}: ${key} has scrub points, so the quiz slider has layers`);
  assert.equal(model.capabilities.find(item=>item.kind==='parts').note,`${contract.parts.length} named parts`,`${id}: the parts note counts the contract`);
  assert.equal(model.capabilities.find(item=>item.kind==='animated').note,`${contract.motions.length} saved motions`);
  assert.ok(model.capabilities.some(item=>item.kind==='exploded'),`${id}: it claims an exploded view and its contract has one`);
  assert.ok(!('partCatalogueUrl' in model),`${id}: a catalogue belongs to a static model; the contract lists the parts now`);
  const file=new URL(`../web/${token[1]}.glb.gz`,import.meta.url);
  if (fs.existsSync(file)) assert.equal(crypto.createHash('sha256').update(zlib.gunzipSync(fs.readFileSync(file))).digest('hex'),contract.asset_sha256,`${id}: the contract is bound to a different GLB than the one in web/`);
}

const cylinder=registry.find(model=>model.id==='cylinder');
assert.deepEqual(cylinder.sources.map(source=>source.localUrl),['./cylinder-reviewed-20261001.glb.gz']);
assert.equal(cylinder.componentCatalogueUrl,'./components.json?v=20261001-reviewed');
assert.equal(cylinder.motionProfileUrl,'./motion.json?v=20261001-reviewed');
assert.equal(cylinder.sources[0].compressed,true);
assert.ok(fs.statSync(new URL('../web/cylinder-reviewed-20261001.glb.gz',import.meta.url)).size>0,'restore the reviewed cylinder from Drive before asset validation');

const engine=registry.find(model=>model.id==='gtsio520-h-v5-teaching-engine');
assert.equal(engine.contractUrl,'./engine-contract.json');

const wright=registry.find(model=>model.id==='wright-1903-engine');
assert.equal(wright.adapter,'static-gltf');
assert.equal(wright.sources[0].localUrl,'./wright-1903-engine.glb?v=20260929-smithsonian-medium');
assert.equal(wright.license,'CC0');
assert.deepEqual(wright.lessonHotspotIds,['magneto','valve','crankcase']);
assert.equal(wright.hotspots.length,6);
assert.ok(wright.lessonHotspotIds.every(id=>wright.hotspots.some(hotspot=>hotspot.id===id)));
assert.ok(fs.statSync(new URL('../web/wright-1903-engine.glb',import.meta.url)).size>1_000_000,'restore the compact reference GLB from Drive before asset validation');

const reconstruction=registry.find(model=>model.id==='wright-1903-reconstruction');
assert.match(reconstruction.sources[0].localUrl,/^\.\/wright-1903-reconstruction\.glb\.gz\?v=[0-9a-f]{12}$/);
assert.match(reconstruction.contractUrl,/^\.\/wright-1903-reconstruction-contract\.json\?v=[0-9a-f]{12}$/);
assert.ok(!('hotspots' in reconstruction),'the second Wright card is the modelled study; the scan card keeps the hotspots');
assert.notEqual(reconstruction.sources[0].driveId,wright.sources[0].driveId,'the modelled study is its own Drive file');
assert.ok(fs.statSync(new URL('../web/wright-1903-reconstruction.glb.gz',import.meta.url)).size>1_000_000,'restore the Wright reconstruction from Drive before asset validation');

const langley=registry.find(model=>model.id==='langley-manly-balzer-1903');
assert.match(langley.sources[0].localUrl,/^\.\/langley-manly-balzer-1903\.glb\.gz\?v=[0-9a-f]{12}$/);
assert.match(langley.contractUrl,/^\.\/langley-manly-balzer-1903-contract\.json\?v=[0-9a-f]{12}$/);
assert.notEqual(langley.sources[0].driveId,reconstruction.sources[0].driveId,'the Langley study is its own Drive file');
assert.ok(fs.statSync(new URL('../web/langley-manly-balzer-1903.glb.gz',import.meta.url)).size>1_000_000,'restore the Langley reconstruction from Drive before asset validation');

const gnome=registry.find(model=>model.id==='gnome-monosoupape-1913');
assert.match(gnome.sources[0].localUrl,/^\.\/gnome-monosoupape-1913\.glb\.gz\?v=[0-9a-f]{12}$/);
assert.match(gnome.contractUrl,/^\.\/gnome-monosoupape-1913-contract\.json\?v=[0-9a-f]{12}$/);
assert.notEqual(gnome.sources[0].driveId,langley.sources[0].driveId,'the Gnome study is its own Drive file');
assert.ok(fs.statSync(new URL('../web/gnome-monosoupape-1913.glb.gz',import.meta.url)).size>1_000_000,'restore the Gnome reconstruction from Drive before asset validation');

const driveId=/^[-\w]{20,}$/;
const merlin=registry.find(model=>model.id==='merlin-iii-operating-study-4');
assert.match(merlin.sources[0].localUrl,/^\.\/merlin-iii-operating-study-4\.glb\.gz\?v=[0-9a-f]{12}$/);
assert.match(merlin.contractUrl,/^\.\/merlin-iii-operating-study-4-contract\.json\?v=[0-9a-f]{12}$/);
const merlinContract=JSON.parse(fs.readFileSync(new URL(`../web/${merlin.contractUrl.replace(/^\.\//,'').split('?')[0]}`,import.meta.url),'utf8'));
assert.equal(merlinContract.parts.length,1110);
assert.equal(merlinContract.motions.length,1);
assert.equal(merlinContract.motions[0].loopable,false,'the sourced propeller ratio cannot close after one four-stroke cycle');
assert.equal(merlinContract.motions[0].loop,false);
assert.match(merlinContract.scope,/cam law.*illustrative/);
assert.match(merlinContract.scope,/remain deferred and stationary/);
assert.ok(!merlin.capabilities.some(item=>item.kind==='exploded'),'this release offers only its checked operating clip');
for (const source of wright.sources) assert.match(source.driveId,driveId);
for (const model of registry.filter(model=>model.sources)) {
  for (const source of model.sources) assert.match(source.driveId,driveId,'published models must have Drive delivery');
}
const transport=JSON.parse(fs.readFileSync(new URL('../web/engine-contract.json',import.meta.url),'utf8')).asset.transport;
assert.match(transport.drive_file_id,driveId);
assert.match(transport.fallback_drive_file_id,driveId);
const config=JSON.parse(fs.readFileSync(new URL('../web/config.json',import.meta.url),'utf8'));
assert.ok(config.drive_api_key,'the restricted Drive browser key must be configured for published model delivery');

// How a model opens, coloured. Only the animated studies read `defaultAppearance` (the cylinder and the whole engine open in their own inspection colours),
// and the historical reconstructions keep the colours of their materials (steel, cast iron, bronze, copper) instead of group colours.
for (const model of registry) {
  if (!('defaultAppearance' in model)) continue;
  assert.ok(['inspection','cad','toy'].includes(model.defaultAppearance),`${model.id}: defaultAppearance is inspection, cad or toy`);
  assert.equal(model.adapter,'animated-study',`${model.id}: only an animated study reads defaultAppearance`);
}
assert.deepEqual(registry.filter(model=>model.defaultAppearance==='cad').map(model=>model.id),['wright-1903-reconstruction','langley-manly-balzer-1903','gnome-monosoupape-1913','merlin-iii-operating-study-4']);
// The two baked Lycoming engines open as the matte plastic kit of their master exports (src/viewer/core/toy-colours.mjs).
assert.deepEqual(registry.filter(model=>model.defaultAppearance==='toy').map(model=>model.id),['lycoming-io320-b1a','lycoming-o320-d2j']);

console.log('unified 3D model registry is valid');
