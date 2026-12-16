import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { checkStudyContract } from '../src/viewer/core/motion-compatibility.mjs';
import { createProceduralStudySampler, indexStudyParts } from '../src/viewer/core/animated-study-motion.mjs';

test('MEDIS system membership is additive to the existing baked study contract', () => {
  const legacy = {
    schema: '4212.animated-study/v1',
    groups: [{ id: 'sump', label: 'Oil sump' }],
    parts: [{ id: 'LW-10828_Oil_sump_casting', group: 'sump', label: 'Oil sump' }],
    motions: [{ id: 'exploded' }],
    asset_sha256: 'a'.repeat(64),
  };
  const enriched = {
    ...legacy,
    systemTaxonomy: 'medis.systems/v1',
    parts: [{
      ...legacy.parts[0],
      primarySystem: 'lubrication',
      secondarySystems: ['induction', 'power_section'],
      role: 'component',
      teardownLayer: 1, // raw O-320 sump tier 2, shifted to outer-first zero-based metadata
      interfaceNote: 'Wet sump incorporates intake passages and closes the crankcase.',
    }],
  };
  assert.deepEqual(checkStudyContract(enriched), checkStudyContract(legacy));
  assert.deepEqual(checkStudyContract(enriched), { schema: legacy.schema, motionApi: null });
  assert.equal(enriched.parts[0].group, legacy.parts[0].group);
  assert.equal(enriched.asset_sha256, legacy.asset_sha256);
  for (const contract of [legacy, enriched]) {
    const root = new THREE.Group();
    const mesh = new THREE.Mesh();
    mesh.name = legacy.parts[0].id;
    mesh.userData.partId = legacy.parts[0].id;
    root.add(mesh);
    const { partsById } = indexStudyParts(root);
    assert.equal(partsById.get(legacy.parts[0].id), mesh);
    const sampler = createProceduralStudySampler(contract, partsById, root);
    assert.equal(sampler.supports({ id: 'exploded' }), false);
    assert.equal(mesh.matrixAutoUpdate, true);
  }
});
