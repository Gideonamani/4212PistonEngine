// What a link-preview card is made from, as web/share-cards/sources.json records it: its picture's SHA-256 and its words, and the card
// layout's version. scripts/build_share_cards.mjs writes it; scripts/test_share_pages.mjs compares it with the site's current content.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Bump when the card design in scripts/build_share_cards.mjs changes, so every card is remade. */
export const CARD_LAYOUT = 3;

export function cardSource(card, webRoot) {
  const file = card.image && path.join(webRoot, card.image);
  const sha256 = file && fs.existsSync(file) ? crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') : null;
  return { layout: CARD_LAYOUT, image: card.image ?? null, image_sha256: sha256, kicker: card.kicker, title: card.title };
}
