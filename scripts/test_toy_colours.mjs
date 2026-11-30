import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { TOY_COLOURS, TOY_FINISH, toyColour } from '../src/viewer/core/toy-colours.mjs';

// The Toy plastic look (src/viewer/core/toy-colours.mjs) recreates the Lycoming master exports: pale castings, navy barrels, gold fittings,
// black ignition and hardware, orange gaskets, all matte. These tests pin what each kind of part becomes and, when the baked engines are
// restored from Drive, that their real parts land in the right colours.

const role = (material, part, own = '#808080') => toyColour(material, part, own).role;

test('each kind of Lycoming part gets its kit colour, by its material name or its part id', () => {
  assert.equal(role('Cylinder barrels · black nitrided steel', 'Cylinder 1 · nitrided_barrel'), 'barrel');
  assert.equal(role('Crankcase and housing · charcoal enamel', 'Crankcase_Left_Half_72081'), 'housing');
  assert.equal(role('Rocker covers and shrouds · gloss black enamel', 'Cylinder 1 · rocker_cover_61247'), 'housing');
  assert.equal(role('Cylinder fins and cast parts · bare satin aluminum', 'Cylinder 1 · cast_head_LW-12416'), 'casting');
  assert.equal(role('Machined steel and stainless', '72566_149_tooth_visual_ring'), 'steel');
  assert.equal(role('Ignition jacket and belt · graphite', 'magneto_1_4373_distributor_housing'), 'black', 'the finish wins over "housing" in the id');
  assert.equal(role('Accessory hardware · zinc-plated steel', 'Cylinder 1 · cover_screw_1_STD-1925'), 'hardware');
  assert.equal(role('Rocker gasket · oxide red', 'Cylinder 1 · rocker_cover_gasket_75906'), 'gasket', 'a gasket under a rocker cover is a gasket, not a cover');
  // Unnamed or generically named materials are recognised by the part id.
  assert.equal(role('Material_12', 'Cylinder 1 · intake_port_gasket'), 'gasket');
  assert.equal(role('mat_5', 'Oil_pump_fastener_1'), 'hardware');
  assert.equal(role('mat_22', 'engine_oil_filter_filter_base_seal'), 'black');
});

test('a part no rule names keeps its own colour, and a pale yellow or tan one becomes the kit gold', () => {
  assert.deepEqual(toyColour('mat_11', 'divider_2524232_2_divider_body_2524232_2', '#dfc99f'), { colour: TOY_COLOURS.gold, role: 'gold' });
  assert.deepEqual(toyColour('Material_13', 'Cylinder 1 · rocker_oil_drain_elbow_MS20823-6D', '#e5cf87'), { colour: TOY_COLOURS.gold, role: 'gold' });
  assert.deepEqual(toyColour('', 'cyl-1-piston', '#d2d7dd'), { colour: '#d2d7dd', role: 'own' }, 'a grey stays grey');
  assert.deepEqual(toyColour('', 'camshaft-and-gear', '#a69678'), { colour: '#a69678', role: 'own' }, 'a dark bronze is not turned gold');
  assert.deepEqual(toyColour('', 'cyl-1-intake-rocker', '#a2b3c4'), { colour: '#a2b3c4', role: 'own' });
});

test('the kit is matte plastic: no metalness, and every colour is a plain sRGB hex', () => {
  assert.equal(TOY_FINISH.metalness, 0);
  assert.ok(TOY_FINISH.roughness >= 0.4 && TOY_FINISH.roughness <= 0.8);
  for (const [name, colour] of Object.entries(TOY_COLOURS)) assert.match(colour, /^#[0-9a-f]{6}$/, name);
});

for (const file of ['web/lycoming-io320-b1a-operating-internals.glb.gz', 'web/lycoming-o320-d2j-operating-internals.glb.gz']) {
  test(`${file}: the castings, barrels, covers, gaskets and fuel fittings take the kit colours`, async (context) => {
    if (!fs.existsSync(file)) return context.skip(`${file} is not restored`);
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const document = await io.readBinary(new Uint8Array(zlib.gunzipSync(fs.readFileSync(file))));
    const hex = (factor) => `#${factor.slice(0, 3).map((v) => Math.round(Math.min(1, v) ** (1 / 2.2) * 255).toString(16).padStart(2, '0')).join('')}`;
    const roles = new Map();
    for (const node of document.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh || node.getExtras()?.motion_helper) continue;
      const id = node.getExtras()?.cad_part_id ?? node.getName();
      for (const primitive of mesh.listPrimitives()) {
        const material = primitive.getMaterial();
        roles.set(id, toyColour(material?.getName() ?? '', id, hex(material?.getBaseColorFactor() ?? [0.5, 0.5, 0.5])).role);
      }
    }
    const expected = {
      'Cylinder 1 · nitrided_barrel': 'barrel',
      'Cylinder 4 · nitrided_barrel': 'barrel',
      Crankcase_Right_Half_72082: 'housing',
      'Cylinder 2 · cast_head_LW-12416': 'casting',
      'Cylinder 3 · rocker_cover_61247': 'housing',
      'Cylinder 1 · rocker_cover_gasket_75906': 'gasket',
    };
    for (const [id, wanted] of Object.entries(expected)) assert.equal(roles.get(id), wanted, `${id}`);
    // The IO-320's sump; the carburetted O-320-D2J has its own.
    if (roles.has('74513_Oil_sump_casting')) assert.equal(roles.get('74513_Oil_sump_casting'), 'housing', 'the oil sump');
    const gold = [...roles].filter(([, r]) => r === 'gold').map(([id]) => id);
    if ([...roles.keys()].some((id) => id.startsWith('divider_'))) assert.ok(gold.some((id) => id.startsWith('divider_')), 'the flow divider is gold');
    assert.ok([...roles.values()].filter((r) => r !== 'own').length > roles.size / 3, 'most of the engine is recognised, not left in its file colours');
  });
}
