// Writes the share pages into the production build (issue #152): dist/s/… for every model, course and lesson
// (scripts/share/share-pages.mjs), and the site's own preview tags into dist/index.html. Runs after vite build, before
// build_service_worker.mjs (see package.json). Fails if a page's card picture is missing: run node scripts/build_share_cards.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { readContent, sharePageHtml, sharePages, sitePreviewTags, siteUrl } from './share/share-pages.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.resolve(process.argv[2] ?? path.join(root, 'dist'));
const site = siteUrl();
const pages = sharePages(readContent(root));

for (const page of pages) {
  if (!fs.existsSync(path.join(dist, page.card))) throw new Error(`${page.path}: no card ${page.card}; run node scripts/build_share_cards.mjs`);
  const file = path.resolve(dist, page.path, 'index.html');
  if (!file.startsWith(dist + path.sep)) throw new Error(`share page outside the build: ${page.path}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, sharePageHtml(page, site));
}

const index = path.join(dist, 'index.html');
const html = fs.readFileSync(index, 'utf8');
if (!html.includes('</head>')) throw new Error('dist/index.html has no </head>');
fs.writeFileSync(index, html.replace('</head>', `    ${sitePreviewTags(site)}\n  </head>`));
console.log(`share pages: ${pages.length} written for ${site}`);
