// The pages shared links go to (issue #152): one small HTML page per model, course and lesson, under s/, with the Open Graph and Twitter
// tags that chat apps and social sites read to draw a link preview, and a one-line script that sends a person on to the app. See
// src/routes/share-links.mjs for the addresses.
//
// Preview crawlers run no JavaScript and never send the part of a link after "#", so these pages are written out as files: by
// scripts/build_share_pages.mjs into the production build, and by the dev server's middleware in vite.config.ts while developing.
// The pictures are the 1200 x 630 cards in web/share-cards/, made by scripts/build_share_cards.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { sharePath } from '../../src/routes/share-links.mjs';

/** Where the site is published. Previews need absolute addresses for the page and its picture; SITE_URL overrides it for another host. */
export const DEFAULT_SITE_URL = 'https://gideonamani.github.io/4212PistonEngine/';
export const SITE_NAME = 'Piston Engine Fundamentals';
export const SITE_DESCRIPTION = 'Interactive 3D study and guided aerospace engineering curriculum for aircraft piston engines.';
export const CARD_FOLDER = 'share-cards';
export const CARD_SIZE = { width: 1200, height: 630 };

export const siteUrl = (value = process.env.SITE_URL) => {
  const url = new URL(value || DEFAULT_SITE_URL);
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.href;
};

/** The site's models, in registry order, and its lesson packs, in manifest order, read from a checkout. */
export function readContent(root) {
  const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  const models = read('src/data/models.json');
  const packs = read('web/lessons-manifest.json').packs.map((pack) => read(path.join('web', pack)));
  return { models, packs };
}

// The lessons a learner can open: the listed ones, and the unlisted ones a step links to (deep dives). The same rule as
// src/data/packMapping.ts; a parked draft gets no page.
const reachableLessons = (pack) => {
  const linked = new Set(pack.lessons.flatMap((lesson) => lesson.steps.flatMap((step) => step.deepDiveLinks || [])));
  return pack.lessons.filter((lesson) => lesson.listed !== false || linked.has(lesson.id));
};

const plain = (value = '') => String(value).replace(/\s+/g, ' ').trim();
/** About what a preview shows before it cuts the text off. */
const clip = (value, length = 200) => {
  const text = plain(value);
  if (text.length <= length) return text;
  const cut = text.slice(0, length - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), length * 0.6)).replace(/[\s,;:.–—-]+$/, '')}…`;
};
const web = (url) => (url ? url.replace(/^\.\//, '').split('?')[0] : undefined);

/**
 * Every share card: the picture it is made from (a path under web/), and the words on it.
 * @returns {{ file: string, kicker: string, title: string, image?: string, shape: 'square' | 'wide' }[]}
 */
export function shareCards({ models, packs }) {
  const cards = [{ file: `${CARD_FOLDER}/site.jpg`, kicker: 'Interactive 3D study', title: 'Aircraft piston engines, explored in 3D', image: 'banners/fundamentals-and-classification.webp', shape: 'wide' }];
  for (const model of models) cards.push({ file: `${CARD_FOLDER}/model-${model.id}.jpg`, kicker: '3D model', title: model.label, image: web(model.previewUrl), shape: 'square' });
  for (const pack of packs) {
    const banner = web(pack.banner);
    cards.push({ file: `${CARD_FOLDER}/course-${pack.id}.jpg`, kicker: 'Course', title: pack.title, image: banner ?? web(pack.thumbnail), shape: banner ? 'wide' : 'square' });
    for (const lesson of reachableLessons(pack)) {
      const thumbnail = web(lesson.thumbnail);
      cards.push({ file: `${CARD_FOLDER}/lesson-${lesson.id}.jpg`, kicker: pack.title, title: lesson.title, image: thumbnail ?? banner, shape: thumbnail ? 'square' : 'wide' });
    }
  }
  return cards;
}

/**
 * Every share page, with what it says and where it sends its visitor.
 * @returns {{ path: string, kind: 'model' | 'course' | 'lesson', ids: Record<string, string>, title: string, description: string, card: string, target: string }[]}
 */
export function sharePages({ models, packs }) {
  const pages = [];
  for (const model of models) {
    pages.push({ path: sharePath({ view: 'explore', model: model.id }), kind: 'model', ids: { model: model.id }, title: model.label, description: clip(model.summary), card: `${CARD_FOLDER}/model-${model.id}.jpg` });
  }
  for (const pack of packs) {
    pages.push({ path: sharePath({ view: 'learn', course: pack.id }), kind: 'course', ids: { course: pack.id }, title: pack.title, description: clip(pack.description), card: `${CARD_FOLDER}/course-${pack.id}.jpg` });
    for (const lesson of reachableLessons(pack)) {
      pages.push({ path: sharePath({ view: 'learn', course: pack.id, lesson: lesson.id }), kind: 'lesson', ids: { course: pack.id, lesson: lesson.id }, title: lesson.title, description: clip(lesson.objective || lesson.purpose || pack.description), card: `${CARD_FOLDER}/lesson-${lesson.id}.jpg`, course: pack.title });
    }
  }
  return pages;
}

const escape = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A value for an inline script, safe inside <script>. */
const literal = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

/** The app address a page sends its visitor to, before its query is added: the same as shareTarget(page, ''). */
const baseTarget = (page) => page.kind === 'model' ? `#/explore?model=${encodeURIComponent(page.ids.model)}`
  : page.kind === 'course' ? `#/learn/${encodeURIComponent(page.ids.course)}`
  : `#/learn/${encodeURIComponent(page.ids.course)}/${encodeURIComponent(page.ids.lesson)}`;

/**
 * The script each share page runs: on to the app, with the view (a model page) or step (a lesson page) the link carries.
 * A function so the test can run it; the page holds its source.
 */
export function redirectScript(page) {
  const root = '../'.repeat(page.path.split('/').filter(Boolean).length);
  return `(function () {
  var target = ${literal(baseTarget(page))}, kind = ${literal(page.kind)}, query = location.search.slice(1);
  if (query && kind === 'model') target += '&' + query;
  if (query && kind === 'lesson') { var step = /(?:^|&)step=(\\d+)/.exec(query); if (step && Number(step[1]) > 0) target += '/step/' + Number(step[1]); }
  location.replace(${literal(root)} + target);
})();`;
}

/** The meta tags for a preview: Open Graph (Facebook, WhatsApp, LinkedIn, Slack, iMessage…) and Twitter's own. */
export function previewTags({ title, description, url, image, imageAlt, type = 'website' }) {
  const tags = [
    ['property', 'og:type', type], ['property', 'og:site_name', SITE_NAME], ['property', 'og:title', title], ['property', 'og:description', description],
    ['property', 'og:url', url], ['property', 'og:image', image], ['property', 'og:image:type', 'image/jpeg'],
    ['property', 'og:image:width', String(CARD_SIZE.width)], ['property', 'og:image:height', String(CARD_SIZE.height)], ['property', 'og:image:alt', imageAlt],
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', title], ['name', 'twitter:description', description], ['name', 'twitter:image', image],
  ];
  return tags.map(([attribute, key, value]) => `<meta ${attribute}="${key}" content="${escape(value)}" />`).join('\n    ');
}

/** A share page's HTML. `site` is the published site's address, ending in "/". */
export function sharePageHtml(page, site) {
  const url = new URL(page.path, site).href;
  const image = new URL(page.card, site).href;
  const heading = page.kind === 'lesson' ? `${page.title} · ${page.course}` : page.title;
  const label = page.kind === 'model' ? 'Open the 3D model' : page.kind === 'course' ? 'Open the course' : 'Open the lesson';
  const root = '../'.repeat(page.path.split('/').filter(Boolean).length);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escape(`${heading} · ${SITE_NAME}`)}</title>
    <meta name="description" content="${escape(page.description)}" />
    <link rel="canonical" href="${escape(url)}" />
    <link rel="icon" href="${root}icons/app-icon.svg" type="image/svg+xml" />
    <meta name="theme-color" content="#061014" />
    ${previewTags({ title: page.title, description: page.description, url, image, imageAlt: `${page.title}, from ${SITE_NAME}` })}
    <script>${redirectScript(page)}</script>
    <style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#061014;color:#e2e8f0;font:16px/1.5 system-ui,sans-serif}main{max-width:36rem;padding:1.5rem}img{width:100%;height:auto;border-radius:12px}a{color:#5eead4}</style>
  </head>
  <body>
    <main>
      <img src="${root}${escape(page.card)}" width="${CARD_SIZE.width}" height="${CARD_SIZE.height}" alt="" />
      <h1>${escape(page.title)}</h1>
      <p>${escape(page.description)}</p>
      <p><a href="${escape(root + baseTarget(page))}">${label}</a></p>
    </main>
  </body>
</html>
`;
}

/** The app page's own preview tags, for a link to the site itself. */
export function sitePreviewTags(site) {
  return previewTags({ title: SITE_NAME, description: SITE_DESCRIPTION, url: site, image: new URL(`${CARD_FOLDER}/site.jpg`, site).href, imageAlt: SITE_NAME });
}
