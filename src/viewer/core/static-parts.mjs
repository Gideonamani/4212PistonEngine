// The part catalogue of a static model: what a learner can tap, search and isolate in a file that carries no contract of its own.
//
// A static model (adapter `static-gltf`) is a GLB with named parts and nothing else. Its parts are told apart by the exported node
// names, so the catalogue lists exactly those names (the id of a part IS its exported name) with a readable label and a group. The
// catalogue is generated from the file (scripts/build_part_catalogue.mjs) and pinned to it by the SHA-256 of the decoded GLB, so a
// replaced model cannot silently keep the list of the old one. Pure, so the rules are tested without a browser.

export const STATIC_PARTS_SCHEMA = '4212.static-parts/v1';

/** The label a learner reads for an exported node name: underscores to spaces, a Blender duplicate suffix (".002") dropped, first letter up. */
export function humanLabel(name) {
  const last = String(name).split('/').pop() ?? '';
  const text = last.replace(/\.\d{3}$/, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  return text ? text[0].toUpperCase() + text.slice(1) : String(name);
}

/**
 * Build a catalogue from the mesh-bearing node names of a model.
 * @param {{
 *   model: string,
 *   assetSha256: string,
 *   evidence: string,
 *   names: string[],
 *   groups: { id: string, label: string }[],
 *   classify: (name: string) => string,
 *   label?: (name: string) => string,
 * }} input
 */
export function buildCatalogue({ model, assetSha256, evidence, names, groups, classify, label = humanLabel }) {
  const known = new Map(groups.map((group) => [group.id, group]));
  const used = new Set();
  // Parts that would read the same (a Blender duplicate such as "bushing.001") are told apart by their order in the file: "Bushing (2 of 3)".
  const wanted = names.map((name) => label(name));
  const total = new Map();
  for (const text of wanted) total.set(text, (total.get(text) ?? 0) + 1);
  const seen = new Map();
  const labels = wanted.map((text) => {
    if (total.get(text) === 1) return text;
    seen.set(text, (seen.get(text) ?? 0) + 1);
    return `${text} (${seen.get(text)} of ${total.get(text)})`;
  });
  const parts = names.map((name, index) => {
    const groupId = classify(name);
    if (!known.has(groupId)) throw Error(`${model}: "${name}" was put in unknown group "${groupId}"`);
    used.add(groupId);
    return {
      id: name,
      label: labels[index],
      group: groupId,
      // Everything said here is read off the file: where the part sits in the grouping, and the name it carries.
      description: `${known.get(groupId).label}. Name in the model file: ${name}.`,
    };
  });
  return {
    schema: STATIC_PARTS_SCHEMA,
    model,
    asset_sha256: assetSha256,
    evidence,
    source: 'Exported node names of the model file; groups and labels are generated from them.',
    groups: groups.filter((group) => used.has(group.id)),
    parts,
  };
}

/**
 * Everything wrong with a catalogue, as sentences (none when it is sound). `names` are the model's mesh-bearing node names, when known.
 * @param {any} catalogue
 * @param {string[] | undefined} names
 * @returns {string[]}
 */
export function catalogueProblems(catalogue, names) {
  const problems = [];
  if (!catalogue || catalogue.schema !== STATIC_PARTS_SCHEMA) return [`schema must be ${STATIC_PARTS_SCHEMA}`];
  if (!/^[0-9a-f]{64}$/.test(catalogue.asset_sha256 ?? '')) problems.push('asset_sha256 must be the 64-character SHA-256 of the decoded GLB');
  const groups = new Map((catalogue.groups ?? []).map((group) => [group.id, group]));
  if (groups.size !== (catalogue.groups ?? []).length) problems.push('group ids must be unique');
  if ([...groups.values()].some((group) => !group.id || !group.label)) problems.push('every group needs an id and a label');
  const ids = (catalogue.parts ?? []).map((part) => part.id);
  if (!ids.length) problems.push('a catalogue needs at least one part');
  if (new Set(ids).size !== ids.length) problems.push('part ids must be unique');
  for (const part of catalogue.parts ?? []) {
    if (!part.label || !part.description) problems.push(`part "${part.id}" needs a label and a description`);
    if (!groups.has(part.group)) problems.push(`part "${part.id}" is in unknown group "${part.group}"`);
  }
  for (const group of groups.values()) if (!(catalogue.parts ?? []).some((part) => part.group === group.id)) problems.push(`group "${group.id}" has no parts`);
  if (names) {
    const have = new Set(names);
    const listed = new Set(ids);
    const missing = ids.filter((id) => !have.has(id));
    const unlisted = names.filter((name) => !listed.has(name));
    if (missing.length) problems.push(`${missing.length} catalogue part(s) are not in the model, e.g. "${missing[0]}"`);
    if (unlisted.length) problems.push(`${unlisted.length} model part(s) are not in the catalogue, e.g. "${unlisted[0]}"`);
  }
  return problems;
}

/** The mesh-bearing node names of a GLB's JSON (in document order): the parts a static model can name. */
export function meshNodeNames(gltfJson) {
  return (gltfJson.nodes ?? []).filter((node) => node.mesh !== undefined && node.name).map((node) => node.name);
}
