# MEDIS canonical system membership compatibility

Companion to [MEDIS PR #157](https://github.com/Gideonamani/medis/pull/157) and
[issue #138](https://github.com/Gideonamani/medis/issues/138).

The producer adds the optional top-level `systemTaxonomy: "medis.systems/v1"`
marker to the existing `4212.animated-study/v1` study contract. Part records may
carry `primarySystem`, `secondarySystems`, `role`, `teardownLayer`,
`interfaceNote`, `variantNote`, and `installationGroup`. The authoritative
14 engineering IDs and installation grouping are maintained by MEDIS
(`core/systems.py`). Envelope-only geometry has
`installationGroup: "installation_structure"` and no engineering primary.
This is static classification, not proof of release eligibility or source
fidelity. The existing `systems` array still describes animated flows.

The legacy group, part identity, asset SHA-256, motion definitions, and schema
remain unchanged. The current consumer treats the new fields as additive and
continues to use legacy groups; this change does not implement system navigation
or change learner presentation. Do not use `teardownLayer` as a motion command;
it describes the producer's existing disassembly order, from layer 0 (or the
lowest present number) outermost to the highest layer for the fixed anchor.
Layers may have gaps; they are ordinal, not motion time. Marked contracts allow
only `component`, `hardware`, `seal`, `blanking_cover`, and `cosmetic` roles.
Consumer taxonomy
validation/navigation is a subsequent phase, not a reason to alter the motion API.

`scripts/test_medis_system_membership.mjs` exercises the existing compatibility
checker and baked-study sampler with and without the additive fields, and runs
as part of `npm test`. No shipped contracts, GLBs or published model registry are
changed by this compatibility fixture.
