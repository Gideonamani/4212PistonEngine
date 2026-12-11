// Link previews (issue #152): every model, course and lesson has a share page whose preview tags are absolute and whose card exists and is
// current, and each page sends its visitor to the screen the link stands for (src/routes/share-links.mjs).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { parseHash } from '../src/routes/route.mjs';
import { shareLink, sharePath, shareTarget } from '../src/routes/share-links.mjs';
import { precachePlan } from './offline/precache-plan.mjs';
import { cardSource } from './share/card-source.mjs';
import { CARD_SIZE, DEFAULT_SITE_URL, readContent, redirectScript, shareCards, sharePageHtml, sharePages, sitePreviewTags, siteUrl } from './share/share-pages.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const WEB = path.join(ROOT, 'web');
const content = readContent(ROOT);
const pages = sharePages(content);
const cards = shareCards(content);

/** Run a page's redirect script as a browser would, opened at `search`, and return where it went. */
const redirect = (page, search = '') => {
  let target;
  vm.runInNewContext(redirectScript(page), { location: { search, replace: (url) => { target = url; } } });
  return target;
};

test('every model, course and lesson a learner can open has one share page', () => {
  const paths = pages.map((page) => page.path);
  assert.equal(new Set(paths).size, paths.length, 'no two pages share a folder');
  for (const model of content.models) assert.ok(paths.includes(`s/model/${model.id}/`), model.id);
  for (const pack of content.packs) {
    assert.ok(paths.includes(`s/learn/${pack.id}/`), pack.id);
    for (const lesson of pack.lessons.filter((item) => item.listed !== false)) assert.ok(paths.includes(`s/learn/${pack.id}/${lesson.id}/`), lesson.id);
  }
  for (const page of pages) assert.ok(page.title && page.description, `${page.path} has a title and description`);
});

test('every page has a current 1200 x 630 JPEG card', () => {
  const recorded = JSON.parse(fs.readFileSync(path.join(WEB, 'share-cards/sources.json'), 'utf8')).cards;
  const stale = [];
  for (const card of cards) {
    const file = path.join(WEB, card.file);
    assert.ok(fs.existsSync(file), `${card.file} exists: run node scripts/build_share_cards.mjs`);
    const bytes = fs.readFileSync(file);
    assert.equal(bytes.readUInt16BE(0), 0xffd8, `${card.file} is a JPEG`);
    // The frame header (SOF0 or SOF2) holds the size.
    const frame = [...bytes.keys()].find((index) => bytes[index] === 0xff && (bytes[index + 1] === 0xc0 || bytes[index + 1] === 0xc2));
    assert.deepEqual({ height: bytes.readUInt16BE(frame + 5), width: bytes.readUInt16BE(frame + 7) }, CARD_SIZE, card.file);
    assert.ok(bytes.length < 200 * 1024, `${card.file} is under 200 KB`);
    if (card.image) assert.ok(fs.existsSync(path.join(WEB, card.image)), `${card.file}: its picture ${card.image} exists`);
    if (JSON.stringify(recorded[card.file]) !== JSON.stringify(cardSource(card, WEB))) stale.push(card.file);
  }
  assert.deepEqual(stale, [], 'these cards are older than their picture or title: run node scripts/build_share_cards.mjs, and look at them');
  for (const page of pages) assert.ok(cards.some((card) => card.file === page.card), `${page.path} has a card`);
  const files = fs.readdirSync(path.join(WEB, 'share-cards')).filter((file) => file.endsWith('.jpg')).map((file) => `share-cards/${file}`);
  assert.deepEqual(files.sort(), cards.map((card) => card.file).sort(), 'no card is left over from a removed page');
});

test('preview tags are absolute, escaped and complete', () => {
  const site = 'https://example.org/app/';
  for (const page of pages) {
    const html = sharePageHtml(page, site);
    const meta = (key) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(html)?.[1];
    assert.equal(meta('og:url'), `${site}${page.path}`, page.path);
    assert.equal(meta('og:image'), `${site}${page.card}`, page.path);
    assert.equal(meta('twitter:card'), 'summary_large_image');
    for (const key of ['og:title', 'og:description', 'og:image:alt', 'twitter:title', 'twitter:image']) assert.ok(meta(key), `${page.path} ${key}`);
    assert.ok(page.description.length <= 200, `${page.path}: the description fits a preview`);
  }
  const html = sharePageHtml({ ...pages[0], title: 'Valves & "rockers" <b>', description: 'a < b' }, site);
  assert.match(html, /content="Valves &amp; &quot;rockers&quot; &lt;b&gt;"/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(sitePreviewTags(site), /og:image" content="https:\/\/example.org\/app\/share-cards\/site.jpg"/);
});

test('the published address is the default, and SITE_URL changes it', () => {
  assert.equal(siteUrl(''), DEFAULT_SITE_URL);
  assert.equal(siteUrl('https://example.org/app'), 'https://example.org/app/');
});

test('each page sends its visitor to the screen the link stands for', () => {
  const examples = {
    model: ['', '?v=1&part=PistonBody,WristPin&focus=xray&cam=1,2,3,4,5,6', '?v=1&part=A%2CB'],
    course: ['', '?step=3'],
    lesson: ['', '?step=4', '?step=0', '?step=abc'],
  };
  for (const kind of Object.keys(examples)) {
    const page = pages.find((item) => item.kind === kind);
    const root = '../'.repeat(page.path.split('/').filter(Boolean).length);
    for (const search of examples[kind]) {
      const target = redirect(page, search);
      assert.ok(target.startsWith(`${root}#/`), `${page.path}${search} goes up to the app: ${target}`);
      assert.deepEqual(parseHash(target.slice(root.length)), parseHash(shareTarget({ kind, ...page.ids }, search)), `${page.path}${search}`);
    }
  }
});

test('a link the app makes comes back as the same screen', () => {
  const base = 'https://example.org/app/index.html';
  const routes = [
    { view: 'explore', model: 'cylinder', shared: 'v=1&part=PistonBody,WristPin&at=40' },
    { view: 'explore', model: 'cylinder' },
    { view: 'learn', course: 'fundamentals-and-classification' },
    { view: 'learn', course: 'fundamentals-and-classification', lesson: 'classification', step: 3 },
  ];
  for (const route of routes) {
    const link = new URL(shareLink(base, route));
    assert.equal(link.origin + link.pathname, `https://example.org/app/${sharePath(route)}`);
    const page = route.view === 'explore' ? { kind: 'model', model: route.model } : route.lesson ? { kind: 'lesson', course: route.course, lesson: route.lesson } : { kind: 'course', course: route.course };
    assert.deepEqual(parseHash(shareTarget(page, link.search)), route);
  }
  assert.equal(shareLink(base, { view: 'learn', course: 'c', lesson: 'l', step: 1 }), 'https://example.org/app/s/learn/c/l/', 'step 1 opens the lesson at its start');
  assert.equal(shareLink(base, { view: 'check' }), 'https://example.org/app/#/check', 'a screen with no share page shares its own address');
});

test('share pages and cards are not saved for offline use', () => {
  const { core, media } = precachePlan(['index.html', 's/model/cylinder/index.html', 'share-cards/site.jpg', 'model-previews/cylinder.webp']);
  assert.deepEqual([...core, ...media], ['index.html', 'model-previews/cylinder.webp']);
});
