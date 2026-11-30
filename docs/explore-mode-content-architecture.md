# Explore-mode content architecture

Status: proposed and evolving. Captures instructor discussion, 20 September 2026. Covers Explore's own content model — the model gallery and the group/component tree inside each model — as distinct from lesson/check content ([lesson-and-assessment-architecture.md](lesson-and-assessment-architecture.md)) and from CAD/geometry contracts ([engine-platform-architecture.md](engine-platform-architecture.md)).

## Relationship to the model registry

Explore's "which model am I looking at" concept and the lesson schema's model registry ([lesson-and-assessment-architecture.md](lesson-and-assessment-architecture.md), v3) are the same underlying registry, entered two different ways:

- **Explore** browses the registry directly — a gallery of separate model loads (engines, subsystems, assemblies), confirmed as the permanent shape rather than one continuous zoom from whole-engine down to one cylinder. Switching models in Explore is a full model load between entries in `src/data/models.json`.
- **Learn** references specific registry entries from inside a lesson step (`modelId` on a `model-pose` step).

Both consume the same adapter capabilities. Explore decides which panels to show from the `ViewerFeatures` returned by the loaded adapter, exactly as the lesson doc's "Explore-mode implication" note describes.

**Implementation status (29 Sep 2026):** the registry has three entries and three adapter types. Capability gating is live: the Wright static-reference adapter returns hotspots only, while the operating models return their component, motion, section and appearance features. The React viewer renders only the returned controls. Registry data lives in `src/data/models.json`; types and lookups live in `src/data/modelRegistry.ts`.

## Component/group hierarchy: arbitrary-depth tree

Confirmed: not a fixed two-level Group → Component structure. Groups can nest to whatever depth a given model's subassemblies actually need, so a group can itself contain child groups as well as components — e.g. a whole-engine model could have `Cylinder bank (left)` → `Cylinder 1` → `Valve train` → individual valve/rocker/pushrod components, however many levels that takes.

Proposed shape — one node type, not two:

```
Node {
  id: string            // stable, same identity discipline as today's component IDs
  label: string
  kind: "group" | "component"
  children?: Node[]     // present on "group" nodes, absent/empty on "component" leaves
  // component-only fields, present when kind === "component":
  function?: string
  material?: string
  evidenceStatus?: EvidenceStatus
  reviewStatus?: ReviewStatus
}
```

A single node type (rather than separate Group and Component types) is what makes isolate-by-group and isolate-by-component the same operation underneath — see below.

## Isolate: component or group, not multi-select

Confirmed: isolate targets exactly one node, and that node can be either a leaf (single component) or a branch (a group, isolating everything under it). Not arbitrary multi-select across unrelated components. This maps directly onto the unified node shape above — `isolate(nodeId)` behaves the same regardless of whether `nodeId` resolves to a group or a component; the only difference is how many meshes end up visible.

## Evidence status and review status: two separate fields

Confirmed as two distinct pieces of data per component, not one field shown two ways:

- **Evidence status** — how the geometry itself is known. Proposed values, grounded in the project's existing vocabulary (README's "Meaning of realistic" section, `EngineReverseEngineering_MEDIS/data/evidence-examples.json`): `documented` (directly sourced from a manual/drawing), `cad-checked` (a selected/derived modelling value verified against CAD), `reconstructed` (contour or feature inferred, not directly sourced), `illustrative` (a teaching approximation, not an engineering claim).
- **Review status** — whether an instructor has actually checked this specific claim. Proposed values: `unreviewed`, `reviewed`, `disputed`.

A component's evidence status doesn't change when its review status changes, and vice versa — a `documented` claim can still be `unreviewed`, and a `reconstructed` claim can be `reviewed` and accepted as the best available approximation. Exact value sets to be cross-checked against `EngineReverseEngineering_MEDIS/data/evidence-examples.json` when this becomes code, not just this doc.

## Section view: global for now

Confirmed as a deliberate simplification: the section cut applies to the whole assembly regardless of what's isolated, not scoped to the current isolation. The user explicitly flagged this as something to revisit later (e.g. a section that respects isolation bounds, or a group-scoped cut), so treat it as a starting default, not a permanent constraint on the schema — the node tree above doesn't need to prevent a future isolation-aware section, it just doesn't need to support one yet.

## Static models with named parts

A GLB with no contract (adapter `static-gltf`) can still be tapped, listed, isolated and spotlighted, if its exported nodes carry distinct names. The Bendix S-20 is the registered example; the two engines started this way and are now baked studies (below). Such a model lists its parts in a **part catalogue**, `web/<id>-parts.json`, generated by `node scripts/build_part_catalogue.mjs` from the node names of the file in `web/` (restore the model first with `scripts/fetch_drive_assets.py`). The model's `partCatalogueUrl` in `src/data/models.json` points to it as `./<id>-parts.json?v=<12 hex digits>`; the script rewrites that token, and `node scripts/build_part_catalogue.mjs --check` fails when a catalogue is stale.

- **Id.** A part's id is its exported node name. The catalogue records the SHA-256 of the decoded GLB, so a replaced model file cannot keep the list of the old one: the node tests regenerate the catalogue from the file and compare.
- **Label and group.** Both are generated from the name by the rules in `scripts/build_part_catalogue.mjs` (underscores to spaces, the Blender `.001` suffix dropped, parts that would read the same numbered "1 of 3" in file order). The groups are a reading aid, not an engineering breakdown: the rules for the two Lycoming engines read the part numbers and words in the names, and the Bendix S-20 groups only whole parts and cut-through parts. If a grouping is wrong, change the rules and regenerate.
- **Description.** Only what is read off the file: the group the part was put in and the name it carries. A static model has no sourced explanation per part, so the card does not pretend to one. Teaching text per part needs a part-store entry and a contract, which is the step from `static-gltf` to `animated-study`.
- **What the learner gets.** Tap a part to name it and see the card; choose it from the Component list; Isolate, Unisolate, Show all; spotlight (Highlight, X-ray, Isolate); hide and undo. The adapter, `src/viewer/adapters/staticGltfAdapter.ts`, offers these through the same `components` and `focus` features as the other adapters, so the existing panel and card need no change. If the file's nodes do not match the catalogue exactly, the adapter logs the mismatch and turns part selection off instead of naming the wrong part.
- **What it does not give.** No motion, no section view, no contract-checked part links. The gallery shows the `parts` icon with a count of the catalogue's parts and nothing more.

## Baked engine studies (the two Lycoming engines)

The IO-320-B1A and O-320-D2J are `animated-study` models whose motions are baked into the GLB, made by the baker (bake_web_motion.py in the lycoming-io320-ttc repository) from the static exports in this repository and their part catalogues (the static GLBs and `web/<id>-parts.json` stay in the manifest and in `scripts/build_part_catalogue.mjs` as the baker's input; they are no longer registered models). The baker adds the operating internals (crankshaft, pistons and rods, camshaft and timing gears, tappets, pushrods, rockers, valves and springs), writes `cad_part_id` on every part, and bakes six clips: `operating-cycle`, `exploded`, `reassembly`, `oil-flow`, `fuel-flow` and `ignition-and-spark`. Its output is the GLB, its gzip transfer copy and a `4212.animated-study/v1` contract bound to the GLB by `asset_sha256`.

- **Where the files are.** Drive, in the models release folder (public by link): `lycoming-io320-b1a-operating-internals-20261130.glb.gz` and the O-320 equivalent. The `Exterior Motion` variants (the static exterior with a crank-nose and exploded clip, no internals) are in the same folder but are not registered. The contract JSON lives in git as `web/<id>-contract.json`.
- **Tokens.** `?v=` on both the GLB and the contract is the first 12 digits of `asset_sha256`, as for the other studies. `scripts/test_model_registry.mjs` checks the tokens, the contract's schema, that the parts and motions counts in the capability notes are the contract's, and, when the GLB is present, that its decoded SHA-256 is `asset_sha256`.
- **One change from the baker's output.** The baker gives `exploded` and `reassembly` a single stage marker. The part quiz's "Pull apart" slider needs at least two layers (`scripts/test_pull_apart.mjs`), and the clip is one smooth move of every part, so the committed contracts mark it at 0, 25, 50, 75 and 100 per cent ("Assembled" to "Fully apart"). The markers describe how far apart the model is, not which parts leave first. A re-bake should emit them too, so the contract in Drive and the one here agree.
- **System markers.** `oil-flow`, `fuel-flow` and `ignition-and-spark` use schematic marker meshes (`extras.motion_helper`) that belong to their clip: the adapter hides them, keeps them out of picking, and shows them over the castings only while that clip is active.
- **Cycle overlay.** Both engines are declared in `src/viewer/engineering/engine-declarations.mjs`, so the operating motion offers the multi-cylinder overlay (airflow, charge particles, spark, firing-order strip, P-V and T-s charts). The overlay draws each cylinder's stroke from the declaration, while the pistons and valves are moved by the baked clip, so the declaration's phase was measured from the clip: at 0 % cylinder 1 is at firing TDC, and the firing TDCs fall at 0°, 180°, 360° and 540° for cylinders 1, 3, 2 and 4. `scripts/test_cycle_timing.mjs` reopens the GLB and measures it again (the TDC where both valves are shut is the firing one; each valve must lift most in its own stroke), so a re-bake that moves the timing fails a test.
- **Colours.** Both open in Toy plastic (`defaultAppearance: toy`): the matte plastic-kit look of the IO-320 master exports from before the local machine was lost, read from screenshots of them (pale castings, navy barrels, gold fittings, black ignition and hardware, orange gaskets). `src/viewer/core/toy-colours.mjs` picks each part's colour from its material name and part id, keeps the file's own colour for a part no rule names, and draws everything without metalness; `scripts/test_toy_colours.mjs` pins it against both baked files. The Look tab still offers Inspection colours and Original CAD colours; any animated study offers Toy plastic too.
- **What is illustrative.** Valve and spark timing, system routes and the separation distances. The O-320-D2J reuses the IO-320's internal CAD, marked illustrative in its contract. The exploded view is not a service procedure.

## Decisions log

- **20 Sep 2026** — Model gallery confirmed as separate model loads (engines/subsystems/assemblies), not one continuous zoom. Same registry Learn's `model-pose` steps reference.
- **20 Sep 2026** — Component hierarchy is an arbitrary-depth tree (groups may contain groups), not fixed at two levels. One node type covers both group and component.
- **20 Sep 2026** — Evidence status and review status are two independent fields per component.
- **20 Sep 2026** — Isolate targets one node, which may be a component or a group; not multi-select.
- **20 Sep 2026** — Section view stays global regardless of isolation state, as a simplicity default explicitly open to revision later.

## Open questions

- Exact `EvidenceStatus`/`ReviewStatus` value sets once cross-checked against `EngineReverseEngineering_MEDIS/data/evidence-examples.json`. Cross-checked 21 Sep 2026 while implementing the schema: `EngineReverseEngineering_MEDIS/data/evidence-examples.json` is a claims ledger for specific CAD dimensional decisions (per-claim, free-text `evidence_category`), not a per-component tag set, so it doesn't hand back a different enum — the proposed `documented`/`cad-checked`/`reconstructed`/`illustrative` values are what's implemented in `web/schema/content-schema.mjs`, still without a real per-component audit behind them (see below).
- Whether group nodes need their own evidence/review status (e.g. "this subassembly's mating interfaces are reconstructed") or only leaf components carry that data. Implemented per this doc's own Node sketch: component-only, for now.
- How deep nesting interacts with the existing six teaching groups (cylinder structure, piston/rings/pin, crank/connecting rod, intake valve train, exhaust valve train, spark plugs) — are those the top level of the tree for the cylinder model, or a separate flat filter that coexists with the deeper tree? Resolved pragmatically for the proof of concept: `web/component-tree.json` (built by `scripts/build_component_tree.mjs` from `web/components.json`) makes these six groups the tree's top level. The current cylinder adapter exposes the equivalent grouping in the React component picker; arbitrary-depth navigation remains future work.
- Still open: no component in `web/components.json` has a real per-component `evidenceStatus`/`reviewStatus` today (every part carries the same placeholder text), so `web/component-tree.json` leaves those fields unset rather than fabricating values — populating them needs an actual per-component evidence/review pass, not a schema decision.
- Resolved 29 Sep 2026: the Wright entry is the minimal reference model — sources, attribution, view presets and hotspots, using the `static-gltf` adapter with no operating controls.
