// Pure helpers for the floating motion player's collapsible Sys View row:
// filters top-level engine systems from a model's component groups and picks a relevant icon key for each system.

import { FOCUS_MODE_LABELS } from '../core/focus-style.mjs';
import { groupComponentIds } from '../core/component-groups.mjs';

/**
 * Top-level selectable systems for the floating player's compact dropdown.
 * Excludes "All groups", nested sub-components (`depth > 0` or `component:*`), and power-path overlays (`path:*`).
 * Falls back to any non-empty groups if a model has only flat groups.
 * @param {Array<{ id: string, label: string, depth?: number }>} groups
 * @returns {Array<{ id: string, label: string }>}
 */
export function selectableSystemGroups(groups = []) {
  const nonAll = groups.filter((g) => Boolean(g?.id) && g.id !== 'all');
  const topLevel = nonAll.filter((g) => !(g.depth && g.depth > 0) && !g.id.startsWith('component:') && !g.id.startsWith('path:'));
  const source = topLevel.length > 0 ? topLevel : nonAll;
  return source.map((g) => ({ id: g.id, label: g.label.replace(/^–\s*/, '').trim() }));
}

/**
 * Chooses a semantic icon key for an engine system from its group id and label.
 * @param {string} groupId
 * @param {string} [label]
 * @returns {'all' | 'oil' | 'ignition' | 'intake' | 'exhaust' | 'cooling' | 'crank' | 'structure'}
 */
export function systemIconKey(groupId, label = '') {
  if (!groupId || groupId === 'all') return 'all';
  // Hyphens and underscores in ids separate words, so `\b` stems match the start of a word only ("showcase" is not a case).
  const text = `${groupId} ${label}`.toLowerCase().replace(/[-_]+/g, ' ');
  // Most specific first: a fuel or exhaust system that also names an electrical part keeps its own icon.
  if (/\b(oil|lubric|sump|scaveng)/.test(text)) return 'oil';
  if (/\bexhaust/.test(text)) return 'exhaust';
  if (/\b(intake|induct|fuel|carb|inject|boost|supercharg|turbo|throttle)/.test(text)) return 'intake';
  if (/\b(ignit|spark|magneto|electric|starter|alternator|generator|charging)/.test(text)) return 'ignition';
  if (/\b(cool|water|radiator)/.test(text)) return 'cooling';
  if (/\b(crankcase|case|cylind|struct|hous|covers?\b|liners?\b|mount|clamps?\b|stays?\b)/.test(text)) return 'structure';
  if (/\b(crank|piston|rods?\b|connecting|timing|cams?\b|camshaft|gear|valve|rocker|governor|vacuum|flywheel|bearing|drive|shaft|propeller)/.test(text)) return 'crank';
  return 'all';
}

/**
 * Whether the selected parts are still exactly the parts of `group`, so the strip may name that system.
 * The Parts panel keeps the group as its list filter while parts are ticked and unticked, so the group alone is not enough.
 * @param {Array<{ id: string, group: string, groups?: string[] }>} components
 * @param {string} group
 * @param {string[]} selectedIds
 */
export function selectionMatchesGroup(components, group, selectedIds) {
  if (!group || group === 'all' || selectedIds.length === 0) return false;
  const ids = groupComponentIds(components, group);
  if (ids.length !== selectedIds.length) return false;
  const selected = new Set(selectedIds);
  return ids.every((id) => selected.has(id));
}

/**
 * Summarizes the active system and display view mode for the always-visible bottom status strip.
 * Nothing counts as selected without selected parts; a system is named only while its parts are exactly the selection.
 * @param {{ group: string, groupSelected?: boolean, selectedCount: number, selectionLabel?: string, focusMode?: 'highlight' | 'xray' | 'isolate' }} state
 * @param {Array<{ id: string, label: string }>} groups
 */
export function summarizeSystemView(state, groups) {
  const hasSelection = state.selectedCount > 0;
  const matchedGroup = hasSelection && state.group && state.groupSelected !== false ? groups.find((g) => g.id === state.group) : undefined;
  const systemLabel = matchedGroup
    ? matchedGroup.label.toUpperCase()
    : state.selectedCount > 0 && state.selectionLabel
      ? state.selectionLabel.toUpperCase()
      : 'ALL SYSTEMS';
  const iconKey = matchedGroup
    ? systemIconKey(matchedGroup.id, matchedGroup.label)
    : state.selectedCount > 0
      ? systemIconKey(state.selectionLabel || '', state.selectionLabel || '')
      : 'all';
  const viewLabel = hasSelection && state.focusMode ? FOCUS_MODE_LABELS[state.focusMode] : undefined;
  return { hasSelection, matchedGroup, systemLabel, iconKey, viewLabel };
}
