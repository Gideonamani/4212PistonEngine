import * as THREE from 'three';
import type { ModelDefinition } from '../../data/modelRegistry';
import { loadGltf } from '../core/assets';
import { groupComponentIds } from '../core/component-groups.mjs';
import { focusModeOrDefault, partLook, partRole, spotlightPalette } from '../core/focus-style.mjs';
import { OVER_GHOST_ORDER } from '../core/ghost-order.mjs';
import { cloneMaterials, disposeObject, frameObjects, meshMaterials, partBoxes } from '../core/modelUtils';
import { createHiddenParts } from '../core/part-visibility.mjs';
import { closeUpOnSpotlight } from '../core/spotlight-closeup';
import { catalogueProblems } from '../core/static-parts.mjs';
import type { AdapterContext, FocusMode, ModelComponent, ModelGroup, ViewerFeatures, ViewerSession, ViewerSnapshot } from '../types';

/** One tappable part of a static model: its catalogue entry, the node the file names it by, and the meshes drawn under that node. */
type Part = { component: ModelComponent; node: THREE.Object3D; meshes: THREE.Mesh[] };

/**
 * Reads the model's part catalogue and matches it to the loaded scene. A static file is told apart by its exported node names (GLTFLoader
 * keeps the exported name in `userData.name` and turns spaces into underscores in `name`). The catalogue must match the model exactly: a
 * partial list would name some parts and silently ignore others, so any mismatch turns part selection off and the model is only viewed.
 */
async function loadParts(definition: ModelDefinition, root: THREE.Object3D, signal: AbortSignal) {
  try {
    const response = await fetch(definition.partCatalogueUrl!, { signal });
    if (!response.ok) throw Error(`the part catalogue is unavailable (HTTP ${response.status})`);
    const catalogue = await response.json();
    const problems = catalogueProblems(catalogue, undefined);
    if (catalogue.model !== definition.id) problems.push(`it is the catalogue of ${catalogue.model}`);
    if (problems.length) throw Error(problems[0]);

    const wanted = new Set<string>(catalogue.parts.map((part: { id: string }) => part.id));
    const nodes = new Map<string, THREE.Object3D>();
    root.traverse((object) => {
      const exported = object.userData?.name ?? object.name;
      if (wanted.has(exported) && !nodes.has(exported)) nodes.set(exported, object);
    });
    const missing = catalogue.parts.filter((part: { id: string }) => !nodes.has(part.id));
    if (missing.length) throw Error(`${missing.length} catalogue part(s) are not in the model, e.g. "${missing[0].id}"`);

    const parts: Part[] = catalogue.parts.map((entry: any) => {
      const node = nodes.get(entry.id)!;
      const meshes: THREE.Mesh[] = [];
      node.traverse((object) => { if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh); });
      return { component: { id: entry.id, label: entry.label, description: entry.description, group: entry.group, source: catalogue.source, evidence: catalogue.evidence }, node, meshes };
    });
    return { parts, groups: catalogue.groups as ModelGroup[] };
  } catch (error) {
    if (signal.aborted) throw error;
    console.error(`${definition.id}: part selection is off: ${(error as Error).message}`);
    return undefined;
  }
}

export async function createStaticGltfSession(definition: ModelDefinition, context: AdapterContext): Promise<ViewerSession> {
  const { runtime, signal, onChange, onProgress } = context;
  const { gltf } = await loadGltf(definition.sources || [], signal, onProgress);
  signal.throwIfAborted();
  const root = gltf.scene;
  runtime.scene.add(root);
  const fitPreset = (viewPreset?: string) => {
    const preset = viewPreset && definition.viewPresets?.[viewPreset];
    runtime.fit(root, preset ? new THREE.Vector3(...preset.direction) : undefined, definition.fitPadding);
  };
  fitPreset(context.viewPreset);
  const allHotspots = definition.hotspots || [];
  const visibleHotspots = (focusHotspots?: string[]) => {
    const permitted = focusHotspots?.length ? focusHotspots : context.profile === 'explore' ? undefined : definition.lessonHotspotIds;
    return permitted?.length ? allHotspots.filter((hotspot) => permitted.includes(hotspot.id)) : allHotspots;
  };
  const hotspots = { items: visibleHotspots(context.focusHotspots) };
  const snapshot: ViewerSnapshot = { status: `${definition.label} ready`, progress: 100 };

  // Part selection, only for a model that has a catalogue and matches it. Without one this session is exactly the plain viewer it always was.
  const catalogue = definition.partCatalogueUrl ? await loadParts(definition, root, signal) : undefined;
  signal.throwIfAborted();
  let partFeatures: Pick<ViewerFeatures, 'components' | 'focus'> | undefined;
  let stopWatchingTheme: (() => void) | undefined;

  if (catalogue) {
    const { parts, groups } = catalogue;
    const byId = new Map(parts.map((part) => [part.component.id, part]));
    const partOfMesh = new Map<THREE.Object3D, string>();
    for (const part of parts) for (const mesh of part.meshes) partOfMesh.set(mesh, part.component.id);

    // The file shares one material between many parts, so restyling a part would restyle its neighbours. Each mesh gets its own copy.
    cloneMaterials(root);
    for (const part of parts) for (const mesh of part.meshes) for (const material of meshMaterials(mesh) as THREE.MeshStandardMaterial[]) material.userData.originalColor = material.color?.clone();

    let selectedId = '';
    let isolatedId = '';
    let isolatedGroupIds: string[] = [];
    let focusIds: string[] = [];
    let focusMode: FocusMode = focusModeOrDefault(context.focusMode);
    const hidden = createHiddenParts();
    const meshesOf = (ids: string[]) => ids.flatMap((id) => byId.get(id)?.meshes ?? []);

    const applyVisibility = () => {
      snapshot.hiddenIds = hidden.ids();
      const spotlight = focusIds.length > 0;
      const focused = new Set(focusIds);
      const group = new Set(isolatedGroupIds);
      for (const part of parts) {
        const id = part.component.id;
        const wanted = group.size ? group.has(id) : !isolatedId || id === isolatedId;
        const visible = wanted && partLook(focusMode, partRole(spotlight, !spotlight || focused.has(id))).visible && !hidden.has(id);
        for (const mesh of part.meshes) mesh.visible = visible;
      }
    };

    const applyAppearance = () => {
      const palette = spotlightPalette(runtime.theme?.());
      const spotlight = focusIds.length > 0;
      const focused = new Set(focusIds);
      snapshot.focusActive = spotlight;
      snapshot.focusMode = focusMode;
      snapshot.focusIds = [...focusIds];
      snapshot.focusFallback = false;
      for (const part of parts) {
        const id = part.component.id;
        const { look } = partLook(focusMode, partRole(spotlight, !spotlight || focused.has(id)));
        const highlighted = look === 'highlight' || id === selectedId;
        const ghosted = look === 'ghost';
        const pale = look === 'pale';
        // While the rest is ghosted, the solid parts are drawn after the ghost so its layers never cover them (core/ghost-order.mjs).
        const overGhost = focusMode === 'xray' && spotlight && !ghosted;
        for (const mesh of part.meshes) {
          mesh.userData.pickContext = ghosted;
          mesh.renderOrder = overGhost ? OVER_GHOST_ORDER : 0;
          for (const material of meshMaterials(mesh) as THREE.MeshStandardMaterial[]) {
            material.userData.solid ??= { transparent: material.transparent, opacity: material.opacity, depthWrite: material.depthWrite };
            const solid = material.userData.solid;
            material.transparent = ghosted || overGhost || (!pale && solid.transparent);
            material.opacity = ghosted ? palette.ghostOpacity : pale ? 1 : solid.opacity;
            material.depthWrite = ghosted ? false : solid.depthWrite;
            material.needsUpdate = true;
            if (material.color) {
              if (ghosted) material.color.set(palette.ghostColor);
              else if (pale) material.color.set(palette.paleColor);
              else if (look === 'highlight') material.color.set(palette.highlightColor);
              else if (material.userData.originalColor) material.color.copy(material.userData.originalColor);
            }
            if (material.emissive) {
              material.emissive.set(highlighted ? palette.highlightEmissive : 0x000000);
              material.emissiveIntensity = highlighted ? 0.72 : 0;
            }
          }
        }
      }
      runtime.render();
    };

    const select = (id: string) => {
      const part = byId.get(id);
      selectedId = part ? id : '';
      isolatedId = '';
      isolatedGroupIds = [];
      snapshot.selectedId = part ? id : undefined;
      snapshot.selectedLabel = part?.component.label;
      snapshot.selectedDescription = part?.component.description;
      snapshot.isolated = false;
      applyVisibility();
      applyAppearance();
      onChange();
    };

    const clearView = () => {
      selectedId = '';
      isolatedId = '';
      isolatedGroupIds = [];
      focusIds = [];
      snapshot.selectedId = undefined;
      snapshot.selectedLabel = undefined;
      snapshot.selectedDescription = undefined;
      snapshot.isolated = false;
    };

    stopWatchingTheme = runtime.onThemeChange?.(() => { applyAppearance(); onChange(); });
    runtime.setPickTargets(parts.flatMap((part) => part.meshes), (object) => {
      const id = partOfMesh.get(object);
      if (id) (context.onPartPick ?? select)(id);
    });

    partFeatures = {
      focus: {
        setMode(mode) {
          focusMode = focusModeOrDefault(mode);
          applyVisibility();
          applyAppearance();
          onChange();
        },
        set(ids, mode, options) {
          const unknown = ids.filter((id) => !byId.has(id));
          if (unknown.length) throw Error(`Unknown part id in the spotlight: ${unknown.join(', ')}.`);
          focusIds = [...ids];
          focusMode = focusModeOrDefault(mode);
          isolatedId = '';
          isolatedGroupIds = [];
          snapshot.isolated = false;
          applyVisibility();
          applyAppearance();
          const spotlit = meshesOf(focusIds);
          // On its own, a small part would be a speck in the middle of the screen.
          if (focusMode === 'isolate' && spotlit.length) frameObjects(runtime, spotlit, root);
          else if (options?.closeUp && spotlit.length) closeUpOnSpotlight(runtime, spotlit, root);
          onChange();
        },
      },
      components: {
        items: parts.map((part) => part.component),
        groups: [{ id: '', label: 'All groups' }, ...groups],
        select,
        isolate() {
          if (!selectedId) return;
          isolatedGroupIds = [];
          isolatedId = selectedId;
          snapshot.isolated = true;
          applyVisibility();
          frameObjects(runtime, meshesOf([selectedId]), root);
          runtime.render();
          onChange();
        },
        isolateGroup(groupId) {
          const ids = groupComponentIds(parts.map((part) => part.component), groupId);
          if (!groupId || groupId === 'all' || !ids.length) return;
          select('');
          focusIds = [];
          isolatedGroupIds = ids;
          snapshot.isolated = true;
          snapshot.selectedLabel = groups.find((group) => group.id === groupId)?.label;
          snapshot.selectedDescription = `${ids.length} parts isolated.`;
          applyVisibility();
          applyAppearance();
          frameObjects(runtime, meshesOf(ids), root);
          onChange();
        },
        showAll() {
          clearView();
          hidden.clear();
          applyVisibility();
          applyAppearance();
          fitPreset(context.viewPreset);
          onChange();
        },
        hide(ids) {
          const hiddenNow = hidden.hide(ids.filter((id) => byId.has(id)));
          if (!hiddenNow.length) return;
          if (hiddenNow.includes(selectedId)) select('');
          applyVisibility();
          runtime.render();
          onChange();
        },
        undoHide() {
          if (!hidden.undo().length) return;
          applyVisibility();
          runtime.render();
          onChange();
        },
        showHidden() {
          if (!hidden.clear()) return;
          applyVisibility();
          runtime.render();
          onChange();
        },
        boxes: () => partBoxes(parts.map((part) => [part.component.id, part.node] as [string, THREE.Object3D])),
        frame(ids) {
          frameObjects(runtime, meshesOf(ids), root);
          onChange();
        },
      },
    };
  }

  return {
    snapshot: () => ({ ...snapshot }),
    update(view) {
      fitPreset(view.viewPreset);
      hotspots.items = visibleHotspots(view.focusHotspots);
      snapshot.activeHotspotId = undefined;
      onChange();
    },
    features: {
      ...partFeatures,
      hotspots: {
        get items() { return hotspots.items; },
        focus(id: string) {
          const hotspot = allHotspots.find((item) => item.id === id);
          if (!hotspot) return;
          snapshot.activeHotspotId = id;
          runtime.focus(new THREE.Vector3(...hotspot.position));
          onChange();
        },
      },
    },
    dispose() {
      stopWatchingTheme?.();
      if (catalogue) runtime.setPickTargets([]);
      runtime.scene.remove(root);
      disposeObject(root);
    },
  };
}
