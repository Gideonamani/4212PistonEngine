import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { selectableSystemGroups, selectionMatchesGroup, summarizeSystemView, systemIconKey } from '../src/viewer/controls/system-view.mjs';

describe('floating motion player Sys View helpers', () => {
  it('filters out All groups, nested component sub-groups, and power-path overlays', () => {
    const groups = [
      { id: '', label: 'All groups' },
      { id: 'all', label: 'All parts' },
      { id: 'sump', label: 'Oil sump and filter', depth: 0 },
      { id: 'component:S01', label: '– Sump casting', depth: 1 },
      { id: 'ignition', label: 'Ignition', depth: 0 },
      { id: 'path:power', label: 'Complete path: Power stroke' },
    ];
    assert.deepEqual(selectableSystemGroups(groups), [
      { id: 'sump', label: 'Oil sump and filter' },
      { id: 'ignition', label: 'Ignition' },
    ]);
  });

  it('picks relevant semantic icons for engine systems', () => {
    assert.equal(systemIconKey('sump', 'Oil sump and filter'), 'oil');
    assert.equal(systemIconKey('lubrication', 'Oil system'), 'oil');
    assert.equal(systemIconKey('ignition', 'Dual Slick 4251 ignition'), 'ignition');
    assert.equal(systemIconKey('starter-charging', 'Starter and alternator'), 'ignition');
    assert.equal(systemIconKey('fuel-induction', 'MA-4SPA carburetor and intake'), 'intake');
    assert.equal(systemIconKey('exhaust', 'Exhaust manifold'), 'exhaust');
    assert.equal(systemIconKey('cooling', 'Water jacket'), 'cooling');
    assert.equal(systemIconKey('timing-train', 'Timing gears and camshaft'), 'crank');
    assert.equal(systemIconKey('cylinder-1', 'Cylinder 1'), 'structure');
    assert.equal(systemIconKey('', 'All systems'), 'all');
  });

  it('matches whole-word stems, most specific system first', () => {
    assert.equal(systemIconKey('efi', 'Electronic fuel injection'), 'intake');
    assert.equal(systemIconKey('crankcase', 'Crankcase halves'), 'structure');
    assert.equal(systemIconKey('connecting-rods', 'Connecting rods'), 'crank');
    assert.equal(systemIconKey('camshaft', 'Camshaft and lifters'), 'crank');
    assert.equal(systemIconKey('display', 'Showcase stand'), 'all');
    assert.equal(systemIconKey('props', 'Prototype brackets'), 'all');
    assert.equal(systemIconKey('becam', 'Becaming'), 'all');
  });

  it('names a system only while its parts are exactly the selection', () => {
    const components = [
      { id: 'S01', group: 'sump' },
      { id: 'S02', group: 'sump' },
      { id: 'I01', group: 'ignition' },
    ];
    assert.equal(selectionMatchesGroup(components, 'sump', ['S02', 'S01']), true);
    assert.equal(selectionMatchesGroup(components, 'sump', ['S01']), false);
    assert.equal(selectionMatchesGroup(components, 'sump', ['S01', 'S02', 'I01']), false);
    assert.equal(selectionMatchesGroup(components, 'sump', []), false);
    assert.equal(selectionMatchesGroup(components, '', ['S01']), false);
  });

  it('summarizes idle, system-selected, and direct-part-selected states for the bottom strip', () => {
    const groups = [
      { id: 'sump', label: 'Oil sump and filter' },
      { id: 'ignition', label: 'Ignition' },
    ];

    const idle = summarizeSystemView({ group: '', selectedCount: 0, focusMode: undefined }, groups);
    assert.equal(idle.hasSelection, false);
    assert.equal(idle.systemLabel, 'ALL SYSTEMS');
    assert.equal(idle.iconKey, 'all');
    assert.equal(idle.viewLabel, undefined);

    const activeSystem = summarizeSystemView({ group: 'sump', selectedCount: 4, focusMode: 'highlight' }, groups);
    assert.equal(activeSystem.hasSelection, true);
    assert.equal(activeSystem.systemLabel, 'OIL SUMP AND FILTER');
    assert.equal(activeSystem.iconKey, 'oil');
    assert.equal(activeSystem.viewLabel, 'Highlight');

    const directPick = summarizeSystemView(
      { group: '', selectedCount: 1, selectionLabel: 'Intake Valve', focusMode: 'isolate' },
      groups,
    );
    assert.equal(directPick.hasSelection, true);
    assert.equal(directPick.systemLabel, 'INTAKE VALVE');
    assert.equal(directPick.iconKey, 'intake');
    assert.equal(directPick.viewLabel, 'Isolate');

    // The Parts panel keeps its group filter after every part is unticked: nothing is selected, so nothing is named or enabled.
    const emptied = summarizeSystemView({ group: 'sump', groupSelected: false, selectedCount: 0, focusMode: undefined }, groups);
    assert.equal(emptied.hasSelection, false);
    assert.equal(emptied.matchedGroup, undefined);
    assert.equal(emptied.systemLabel, 'ALL SYSTEMS');

    // Some parts unticked: the strip names the selection, not the whole system.
    const partial = summarizeSystemView(
      { group: 'sump', groupSelected: false, selectedCount: 2, selectionLabel: '2 components', focusMode: 'highlight' },
      groups,
    );
    assert.equal(partial.hasSelection, true);
    assert.equal(partial.matchedGroup, undefined);
    assert.equal(partial.systemLabel, '2 COMPONENTS');
  });
});
