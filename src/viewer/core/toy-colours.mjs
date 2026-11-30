// The "Toy plastic" look: the model as a painted plastic kit, matte, in a few clear colours. Plain JavaScript so a Node test can pin it.
//
// It recreates the look of the Lycoming IO-320 master exports from before the local machine was lost (only screenshots survive): pale grey
// castings, navy cylinder barrels, yellow-gold fittings, near-black ignition and hardware, orange gaskets, all without a metal sheen. The colours
// were read from those screenshots. A part's colour is chosen from what its material and its part id say it is (the exporter names materials
// "<what> · <finish>", such as "Cylinder barrels · black nitrided steel"); a part the rules do not recognise keeps the file's own colour, with
// a pale yellow or tan one turned to the kit's gold, so any model can be shown this way. Every part is drawn without metalness, because a
// polished metal shows its surroundings and not its paint.

export const TOY_COLOURS = Object.freeze({
  casting: '#dfe3e8', // cylinder heads, fins and other cast parts: near white
  housing: '#c3cad3', // crankcase, sump, accessory housing, rocker covers and shrouds: pale cool grey
  steel: '#e6e9ec', // machined steel: white
  barrel: '#263549', // cylinder barrels: navy
  gold: '#e4c84e', // fittings, the flow divider, elbows and terminals
  black: '#1d1f24', // ignition, belts, seals
  hardware: '#2b2f36', // screws, studs and fasteners
  gasket: '#d9913f', // gaskets: orange
});

export const TOY_FINISH = Object.freeze({ metalness: 0, roughness: 0.55 });

// First match wins; each rule is tried against "<material name> <part id>".
const RULES = [
  [/barrel|nitrided/i, 'barrel'],
  [/gasket/i, 'gasket'],
  [/graphite|rubber|belt|\bseal\b|_seal|seal_/i, 'black'],
  [/zinc|hardware|screw|stud|fastener|bolt|\bnut\b|_nut/i, 'hardware'],
  [/crankcase|housing|sump|rocker.?cover|shroud/i, 'housing'],
  [/fins|cast part|alumin/i, 'casting'],
  [/machined|stainless/i, 'steel'],
];

const channels = (hex) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);

/** Hue (degrees), saturation and lightness of an sRGB colour, each 0..1 but the hue. */
function hsl(hex) {
  const [r, g, b] = channels(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (!delta) return { hue: 0, saturation: 0, lightness };
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  const hue = max === r ? 60 * (((g - b) / delta) % 6) : max === g ? 60 * ((b - r) / delta + 2) : 60 * ((r - g) / delta + 4);
  return { hue: (hue + 360) % 360, saturation, lightness };
}

/**
 * The toy colour for one material of one part.
 * @param {string} materialName  the material's name in the file ('' when it has none)
 * @param {string} partId        the part's id in the contract
 * @param {string} ownColour     the file's own colour for it, as '#rrggbb' sRGB
 * @returns {{ colour: string, role: string }}  the colour as '#rrggbb' sRGB, and which rule chose it ('own' when none did)
 */
export function toyColour(materialName, partId, ownColour) {
  const text = `${materialName || ''} ${partId || ''}`;
  for (const [pattern, role] of RULES) if (pattern.test(text)) return { colour: TOY_COLOURS[role], role };
  const { hue, saturation, lightness } = hsl(ownColour);
  if (hue >= 25 && hue <= 60 && saturation >= 0.2 && lightness >= 0.65) return { colour: TOY_COLOURS.gold, role: 'gold' };
  return { colour: ownColour, role: 'own' };
}
