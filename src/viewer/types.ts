import type * as THREE from 'three';
import type { LearnerPart } from '../data/learnerPartDetails';

export type ViewerProfile = 'explore' | 'lesson-dynamic' | 'lesson-reference';
export type InteractionMode = 'orbit' | 'pan';
export type SectionAxis = 'x' | 'y' | 'z';
/**
 * A section plane a lesson step recommends. `normal` points toward the half that is cut away, in the model's own axes; `offset` (0 to 1,
 * default 0.5) is where the plane sits across the model along that normal, 0.5 being the middle. See web/schema/content-schema.mjs.
 */
export type SectionPlaneSpec = { label: string; normal: [number, number, number]; offset?: number };
export type AppearanceMode = 'inspection' | 'cad' | 'toy';
/** How a spotlight (a step's focusParts) draws attention: colour the parts, x-ray the rest, or isolate the parts. See core/focus-style.mjs. */
export type FocusMode = 'highlight' | 'xray' | 'isolate';

export type ModelHotspot = {
  id: string;
  label: string;
  description: string;
  position: [number, number, number];
};

export type ModelComponent = {
  id: string;
  label: string;
  description: string;
  group: string;
  source?: string;
  evidence?: string;
  groups?: string[];
  /** Extra words the Parts search matches besides the label and description (other names a learner may type). */
  searchText?: string;
  /** The learner-facing details of this part, for a model that has them. A Check quiz asks about the part from them. */
  details?: LearnerPart;
};

export type ModelGroup = {
  id: string;
  label: string;
  /** How deep the group sits in the model's subassembly tree (0 is a whole system), for a model whose data says. */
  depth?: number;
  /** The question the group answers ("How is combustion started?"), for a model whose data says. */
  question?: string;
};

/** The box a part occupies in the model's world space, at the pose it opened in. */
export type PartBox = {
  id: string;
  min: [number, number, number];
  max: [number, number, number];
};

export type ViewerSnapshot = {
  status: string;
  progress?: number;
  selectedId?: string;
  selectedLabel?: string;
  selectedDescription?: string;
  /** The learner-facing details of the selected part, for a model that has them (the GTSIO-520-H whole engine). */
  selectedDetails?: LearnerPart;
  isolated?: boolean;
  /** The parts the learner has hidden to look beneath them (see features.components.hide). */
  hiddenIds?: string[];
  appearance?: AppearanceMode;
  angle?: number;
  playing?: boolean;
  motionNote?: string;
  assemblyNotice?: string;
  cycleEnabled?: boolean;
  cycleNote?: string;
  /** Which thermodynamic cycle this operating cylinder models ('otto', 'diesel', or 'two-stroke'). */
  cycleType?: 'otto' | 'diesel' | 'two-stroke';
  /** Whether the operating cylinder runs Ideal (air-standard) or Practical (finite burn, valve overlap) cycle cues. */
  cycleMode?: 'ideal' | 'practical';
  /** How the enclosing cylinder walls are revealed while air–fuel flow cues are active. */
  cycleReveal?: 'ghost' | 'section' | 'solid';
  /** Fuel delivery comparison: GTSIO-520-H continuous port injection vs illustrative upstream carburetted premix. */
  cycleFuelSystem?: 'injected' | 'carburetted';
  /** Toggleable air–fuel flow sub-layers. */
  cycleLayers?: { air: boolean; fuel: boolean; chamber: boolean };
  /** Whether the currently selected motion supports air–fuel cycle cues (true by default for single-cylinder operating mode). */
  cycleAvailable?: boolean;
  /** Active hero cylinder ID on multi-cylinder engines (drives detailed flow ribbons and P–V / T–s charts). */
  cycleHeroCylinderId?: string;
  /** Live firing-order status across all cylinders on multi-cylinder engines. */
  cycleFiringOrder?: { id: string; label: string; angleDeg: number; stroke: 'intake' | 'compression' | 'power' | 'exhaust'; firing: boolean }[];
  /** Illustrative fluid/torque flow overlay state for non-engine mechanical studies (tappet, oil pump, accessories). */
  mechanismFlowEnabled?: boolean;
  mechanismFlowAvailable?: boolean;
  mechanismFlowPhase?: string;
  sectionEnabled?: boolean;
  sectionAxis?: SectionAxis;
  sectionPosition?: number;
  sectionFlipped?: boolean;
  /** The label of the plane this lesson step recommends for cutting, if it names one, and whether it is the plane in force. */
  sectionRecommended?: string;
  sectionOnRecommended?: boolean;
  activeHotspotId?: string;
  savedMotionId?: string;
  motionProgress?: number;
  motionStage?: string;
  /** The playback speed (1 is normal) and whether the motion in view repeats when it reaches its end. */
  motionSpeed?: number;
  motionLoop?: boolean;
  /** Whether a cycle motion shows the core mechanism with ghosted housing ('core') or the full assembly ('assembled'). */
  motionViewMode?: 'core' | 'assembled';
  motionAllowAssembled?: boolean;
  powerPathId?: string;
  powerPathNote?: string;
  /** Whether a spotlight is active, and how it is drawn. Only models that spotlight parts report them. */
  focusActive?: boolean;
  focusMode?: FocusMode;
  /** The active spotlight targets, empty while the spotlight is off. */
  focusIds?: string[];
  /** The spotlight is drawn as X-ray although Highlight was asked for, because Highlight would hide a part that sits inside another. */
  focusFallback?: boolean;
};

export type ViewerFeatures = {
  powerPaths?: {
    items: { id: string; label: string }[];
    select: (id: string) => void;
    isolate: () => void;
  };
  components?: {
    items: ModelComponent[];
    groups: ModelGroup[];
    select: (id: string) => void;
    isolate: () => void;
    isolateGroup?: (groupId: string) => void;
    /** Brings every part back: hidden ones, an isolation and a spotlight alike. */
    showAll: () => void;
    /**
     * Hide these parts so the learner can see what lies beneath them. A hidden part cannot be tapped, and hiding the selected part clears
     * the selection. Throws nothing for an unknown id; it is ignored.
     */
    hide?: (ids: string[]) => void;
    /** Bring back the parts the latest hide took away. */
    undoHide?: () => void;
    /** Bring back every hidden part and leave everything else as it is. */
    showHidden?: () => void;
    /** The box each part occupies, for judging which parts are big enough to tap and which sit inside others. */
    boxes?: () => PartBox[];
    /** Move the camera to look at these parts. What is drawn stays as it is, and Reset still returns to the whole model. */
    frame?: (ids: string[]) => void;
  };
  motion?: {
    setAngle: (angle: number) => void;
    setPlaying: (playing: boolean) => void;
    reset: () => void;
    /** Playback speed as a multiple of normal, for the crank and for saved motions alike. */
    setSpeed?: (speed: number) => void;
    /** Whether the motion in view starts again when it reaches its end (the crank goes round and round; a saved motion stops). */
    setLoop?: (loop: boolean) => void;
    /** The strokes of the cycle over the crank's 720 degrees, in angle order, for naming the scrubber's track. */
    strokes?: { label: string; start: number; end: number }[];
  };
  savedMotions?: {
    items: { id: string; label: string; stages: { label: string; progress: number; note?: string }[] }[];
    select: (id: string) => void;
    setProgress: (value: number) => void;
    step: (direction: number) => void;
    setViewMode?: (mode: 'core' | 'assembled') => void;
  };
  cycleCues?: {
    setEnabled: (enabled: boolean) => void;
    setMode?: (mode: 'ideal' | 'practical') => void;
    setReveal?: (reveal: 'ghost' | 'section' | 'solid') => void;
    setFuelSystem?: (system: 'injected' | 'carburetted') => void;
    setLayer?: (layer: 'air' | 'fuel' | 'chamber', enabled: boolean) => void;
    /** Seek directly to a 0..720° (or 0..360°) cycle angle for the active cylinder (used by Cycle Split charts & slider). */
    seekAngle?: (angleDeg: number) => void;
    /** Available cylinders on multi-cylinder engines for hero-cylinder tracking. */
    cylinders?: { id: string; label: string }[];
    setHeroCylinder?: (id: string) => void;
  };
  mechanismFlow?: {
    label: string;
    subtitle: string;
    setEnabled: (enabled: boolean) => void;
  };
  section?: {
    setEnabled: (enabled: boolean) => void;
    setAxis: (axis: SectionAxis) => void;
    setPosition: (position: number) => void;
    flip: () => void;
    reset: () => void;
    /** Switch to the plane the current lesson step recommends. Does nothing when it names none. */
    useRecommended: () => void;
  };
  appearance?: {
    /** The colour treatments this model offers, in the order the Look tab lists them; without it, Inspection colours and Original CAD colours. */
    modes?: AppearanceMode[];
    setMode: (mode: AppearanceMode) => void;
  };
  hotspots?: {
    items: ModelHotspot[];
    focus: (id: string) => void;
  };
  /** The spotlight: parts drawn apart from the rest, as one of the three modes says. */
  focus?: {
    /** Change how the current spotlight is drawn, until the next step sets its own. Does nothing while no spotlight is active. */
    setMode: (mode: FocusMode) => void;
    /**
     * Explore: spotlight these parts (an empty list clears the spotlight), drawn as `mode`. Unlike a lesson step's focusParts it leaves the
     * selection where it is, so the learner can keep choosing parts while the spotlight follows, and it moves the camera only to bring an
     * isolated part into frame, or, with `closeUp`, to zoom in on the spotlit parts (core/spotlight-framing.mjs). Lesson part chips leave
     * `closeUp` off, so they never move the camera. `reveal: false` keeps Highlight as Highlight even when it hides a part inside another
     * (Explore, where X-ray is the learner's choice); it is on otherwise and for every lesson step.
     */
    set: (ids: string[], mode: FocusMode, options?: { closeUp?: boolean; reveal?: boolean }) => void;
  };
};

/** The per-step view a lesson can change on an already-loaded model, so consecutive steps do not reload the scene. */
export type ViewUpdate = {
  savedMotionId?: string;
  motionProgress?: number;
  motionViewMode?: 'core' | 'assembled';
  initialAngle?: number;
  initialCycle?: boolean;
  viewPreset?: string;
  focusHotspots?: string[];
  focusParts?: string[];
  /** How focusParts is drawn; omitted means x-ray. */
  focusMode?: FocusMode;
  /** A plane chosen for seeing this step's component best, offered beside X, Y and Z in the section controls. */
  sectionPlane?: SectionPlaneSpec;
};

export type ViewerSession = {
  features: ViewerFeatures;
  snapshot: () => ViewerSnapshot;
  update?: (view: ViewUpdate) => void;
  dispose: () => void;
};

export type ViewerRuntime = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: import('three/examples/jsm/controls/OrbitControls.js').OrbitControls;
  render: () => void;
  /** Flush the latest scene synchronously for image capture; interactive updates use render(). */
  renderNow?: () => void;
  fit: (object: THREE.Object3D, direction?: THREE.Vector3, padding?: number) => void;
  focus: (target: THREE.Vector3, distance?: number) => void;
  resetView: () => void;
  setInteractionMode: (mode: InteractionMode) => void;
  setPickTargets: (objects: THREE.Object3D[], onPick?: (object: THREE.Object3D, point: THREE.Vector3) => void) => void;
  setAnimationCallback: (callback?: (elapsedSeconds: number) => boolean) => void;
  /** The theme the page is in ('neutral' for a runtime drawing on a transparent background). Optional because a model can be driven without a page (the Node tests do), and then it is dark. */
  theme?: () => 'light' | 'dark' | 'neutral';
  /** Call `listener` when the page changes theme, for what a model draws in the theme's colours; the returned function stops it. */
  onThemeChange?: (listener: () => void) => () => void;
  dispose: () => void;
};

export type AdapterContext = ViewUpdate & {
  runtime: ViewerRuntime;
  profile: ViewerProfile;
  signal: AbortSignal;
  onChange: () => void;
  onProgress: (status: string, progress?: number) => void;
  /** Route a canvas pick through the host selection controller. */
  onPartPick?: (id: string) => void;
};
