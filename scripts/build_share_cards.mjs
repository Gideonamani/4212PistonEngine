// Makes the link-preview pictures (issue #152): a 1200 x 630 JPEG card for the site and for every model, course and lesson, in
// web/share-cards/, from the picture each already has (the Explore gallery preview, the course banner, the lesson thumbnail) and its
// title. The share pages (scripts/share/share-pages.mjs) name them in og:image.
//
//   node scripts/build_share_cards.mjs          remake the cards whose picture or words have changed, and any that are missing
//   node scripts/build_share_cards.mjs --all    remake every card
//
// web/share-cards/sources.json records the SHA-256 of the picture and the words each card was made from; scripts/test_share_pages.mjs
// fails while a card is older than what it shows, so a re-rendered model preview or a renamed lesson needs this run again.
// Renders in headless Chromium with the app's fonts (from Google Fonts, so it needs the network).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { CARD_SIZE, readContent, shareCards } from './share/share-pages.mjs';
import { cardSource, CARD_LAYOUT } from './share/card-source.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const WEB = path.join(ROOT, 'web');
const sourcesPath = path.join(WEB, 'share-cards', 'sources.json');
const all = process.argv.includes('--all');

const cards = shareCards(readContent(ROOT));
const recorded = fs.existsSync(sourcesPath) ? JSON.parse(fs.readFileSync(sourcesPath, 'utf8')).cards ?? {} : {};
const due = cards.filter((card) => all || !fs.existsSync(path.join(WEB, card.file)) || JSON.stringify(recorded[card.file]) !== JSON.stringify(cardSource(card, WEB)));

const escape = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const dataUrl = (file) => `data:image/${path.extname(file).slice(1).replace('jpg', 'jpeg')};base64,${fs.readFileSync(path.join(WEB, file)).toString('base64')}`;
const icon = dataUrl('icons/app-icon.svg').replace('image/svg;', 'image/svg+xml;');

// A hyphenated name (IO-320-B1A, GTSIO-520-H) stays on one line.
const unbroken = (title) => escape(title).replace(/\S*\w-\w\S*/g, (word) => `<span style="white-space:nowrap">${word}</span>`);

// The title gets smaller as it gets longer, so even "Valve Train, Accessories & Power Generation" fits in three lines.
const titleSize = (title) => (title.length <= 24 ? 76 : title.length <= 40 ? 64 : title.length <= 60 ? 54 : 46);

const page = (card) => `<!doctype html><html><head>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@700&family=Plus+Jakarta+Sans:wght@500;700;800&display=block" rel="stylesheet">
<style>
  * { box-sizing: border-box; margin: 0; }
  body { width: ${CARD_SIZE.width}px; height: ${CARD_SIZE.height}px; overflow: hidden; position: relative; color: #f1f5f9;
    font-family: 'Plus Jakarta Sans', Inter, sans-serif;
    background: radial-gradient(circle at 78% 45%, #0d3b40 0%, #082127 38%, #061014 72%); }
  .art { position: absolute; top: 0; right: 0; height: 100%; display: flex; align-items: center; justify-content: center; }
  .art.square { width: 600px; padding: 36px 48px 36px 0; }
  .art.square img { width: 540px; height: 540px; object-fit: contain; filter: drop-shadow(0 18px 40px rgba(0,0,0,.45)); }
  .art.square.photo img { object-fit: cover; border-radius: 28px; width: 500px; height: 500px; box-shadow: 0 18px 50px rgba(0,0,0,.5); }
  .art.wide { width: 720px; }
  .art.wide img { width: 100%; height: 100%; object-fit: cover; }
  .art.wide::after { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, #061014 0%, rgba(6,16,20,.85) 22%, rgba(6,16,20,0) 60%); }
  .text { position: absolute; left: 72px; top: 0; bottom: 0; width: ${card.shape === 'wide' ? 600 : 520}px; display: flex; flex-direction: column; justify-content: center; gap: 22px; z-index: 1; }
  .kicker { font: 700 22px/1.3 'JetBrains Mono', monospace; letter-spacing: .14em; text-transform: uppercase; color: #5eead4; }
  h1 { font-weight: 800; font-size: ${titleSize(card.title)}px; line-height: 1.08; letter-spacing: -.02em; text-wrap: balance;
    display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; text-shadow: 0 2px 18px rgba(6,16,20,.6); }
  .brand { position: absolute; left: 72px; bottom: 52px; display: flex; align-items: center; gap: 14px; font-weight: 700; font-size: 24px; color: #cbd5e1; z-index: 1; }
  .brand img { width: 44px; height: 44px; border-radius: 10px; }
  .bar { position: absolute; left: 0; top: 0; bottom: 0; width: 10px; background: #2dd4bf; }
</style></head><body>
  <div class="bar"></div>
  ${card.image ? `<div class="art ${card.shape}"><img src="${dataUrl(card.image)}" alt=""></div>` : ''}
  <div class="text"><div class="kicker">${escape(card.kicker)}</div><h1>${unbroken(card.title)}</h1></div>
  <div class="brand"><img src="${icon}" alt="">Piston Engine Fundamentals</div>
</body></html>`;

if (!due.length) {
  console.log(`share cards: all ${cards.length} up to date`);
} else {
  const browser = await chromium.launch();
  const tab = await browser.newPage({ viewport: CARD_SIZE, deviceScaleFactor: 1 });
  for (const card of due) {
    if (card.image && !fs.existsSync(path.join(WEB, card.image))) throw new Error(`${card.file}: no picture ${card.image}`);
    await tab.setContent(page(card), { waitUntil: 'networkidle' });
    await tab.evaluate(() => document.fonts.ready);
    // A square picture with its own background (a photograph, or a render on a backdrop) gets a rounded frame; a cut-out render on a
    // transparent background stands free.
    await tab.evaluate(async () => {
      const art = document.querySelector('.art.square');
      const img = art?.querySelector('img');
      if (!img) return;
      await img.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
      const context = canvas.getContext('2d');
      context.drawImage(img, 0, 0);
      if (context.getImageData(2, 2, 1, 1).data[3] > 250) art.classList.add('photo');
    });
    const fonts = await tab.evaluate(() => document.fonts.check("800 40px 'Plus Jakarta Sans'"));
    if (!fonts) throw new Error('the card fonts did not load (Google Fonts unreachable?)');
    fs.mkdirSync(path.dirname(path.join(WEB, card.file)), { recursive: true });
    await tab.screenshot({ path: path.join(WEB, card.file), type: 'jpeg', quality: 82 });
    recorded[card.file] = cardSource(card, WEB);
    console.log(`${card.file}  ${(fs.statSync(path.join(WEB, card.file)).size / 1024).toFixed(0)} KB`);
  }
  await browser.close();
}

// Keep only the cards that still have a page, in a stable order.
const known = new Set(cards.map((card) => card.file));
for (const file of fs.readdirSync(path.join(WEB, 'share-cards'))) {
  if (file.endsWith('.jpg') && !known.has(`share-cards/${file}`)) { fs.rmSync(path.join(WEB, 'share-cards', file)); console.log(`removed share-cards/${file}`); }
}
const sorted = Object.fromEntries(cards.map((card) => [card.file, recorded[card.file]]));
fs.writeFileSync(sourcesPath, `${JSON.stringify({ schema: '4212.share-cards/v1', layout: CARD_LAYOUT, description: 'What each link-preview card in this folder was made from: the SHA-256 of its picture (a path under web/) and its words. Made by scripts/build_share_cards.mjs; scripts/test_share_pages.mjs checks it.', cards: sorted }, null, 2)}\n`);
