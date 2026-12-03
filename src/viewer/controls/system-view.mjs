// Pure helpers for the floating motion player's collapsible Sys View row:
// filters top-level engine systems from a model's component groups and picks a relevant icon key for each system.

import { FOCUS_MODE_LABELS } from '../core/focus-style.mjs';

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
  const text = `${groupId} ${label}`.toLowerCase();
  if (/(oil|lubric|sump|scavenge)/.test(text)) return 'oil';
  if (/(ignit|spark|magneto|electr|starter|alternator|generator|charging)/.test(text)) return 'ignition';
  if (/(exhaust)/.test(text)) return 'exhaust';
  if (/(intake|induct|fuel|carb|boost|supercharg|throttle)/.test(text)) return 'intake';
  if (/(cool|water|radiator)/.test(text)) return 'cooling';
  if (/(crank|piston|rod|timing|cam|gear|valve|rocker|governor|vacuum|flywheel|bearing|drive|shaft|propeller)/.test(text)) return 'crank';
  if (/(case|cylind|struct|hous|cover|liner|mount|clamp|stay)/.test(text)) return 'structure';
  return 'all';
}

/**
 * Summarizes the active system and display view mode for the always-visible bottom status strip.
 * @param {{ group: string, selectedCount: number, selectionLabel?: string, focusMode?: 'highlight' | 'xray' | 'isolate' }} state
 * @param {Array<{ id: string, label: string }>} groups
 */
export function summarizeSystemView(state, groups) {
  const matchedGroup = state.group ? groups.find((g) => g.id === state.group) : undefined;
  const hasSelection = Boolean(matchedGroup) || state.selectedCount > 0;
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
