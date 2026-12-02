// The service worker's request handling (scripts/offline/service-worker.js), run in a sandbox with a stand-in Cache Storage and network.
// The case that matters: a learner's device holds the saved files of an older build, the new page asks for a contract under a new
// ?v=<asset hash>, and the older saved copy must not answer it (it would fail the app's asset hash check after a model update).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const SCOPE = 'https://example.test/site/';
const template = fs.readFileSync(new URL('./offline/service-worker.js', import.meta.url), 'utf8');

/** A minimal Cache Storage: named caches of URL -> body, matching with or without the query string. */
function fakeCaches() {
  const stores = new Map();
  const strip = (url) => url.split('?')[0];
  const lookup = (store, url, ignoreSearch) => {
    if (store.has(url)) return store.get(url);
    if (ignoreSearch) for (const [key, body] of store) if (strip(key) === strip(url)) return body;
    return undefined;
  };
  return {
    stores,
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async put(request, response) { store.set(typeof request === 'string' ? request : request.url, await response.text()); },
        async addAll(urls) { for (const url of urls) store.set(url, `saved ${url}`); },
        async match(request) { return lookup(store, typeof request === 'string' ? request : request.url, false); },
      };
    },
    async match(request, { ignoreSearch = false, cacheName } = {}) {
      const url = typeof request === 'string' ? request : request.url;
      for (const [name, store] of stores) {
        if (cacheName && name !== cacheName) continue;
        const body = lookup(store, url, ignoreSearch);
        if (body !== undefined) return new Response(body);
      }
      return undefined;
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
  };
}

/** Loads the worker with VERSION, CORE and MEDIA as the build would set them, and returns a way to send it fetches. */
function loadWorker({ version = 'b2', core = ['index.html', 'lycoming-io320-b1a-contract.json'], online = true, network = {} } = {}) {
  const caches = fakeCaches();
  const handlers = {};
  const fetched = [];
  const fetchImpl = async (request) => {
    const url = typeof request === 'string' ? request : request.url;
    fetched.push(url);
    if (!online) throw new TypeError('offline');
    return new Response(network[url] ?? `network ${url}`, { status: 200 });
  };
  const self = { location: new URL('sw.js', SCOPE).href, addEventListener: (type, handler) => { handlers[type] = handler; }, skipWaiting() {}, clients: { claim() {} } };
  const source = `const VERSION = ${JSON.stringify(version)};\nconst CORE = ${JSON.stringify(core)};\nconst MEDIA = [];\n${template}`;
  vm.runInNewContext(source, { self, caches, fetch: fetchImpl, URL, Response, Promise, console });
  const request = async (path) => {
    let reply;
    handlers.fetch({ request: { method: 'GET', mode: 'cors', url: new URL(path, SCOPE).href }, respondWith: (promise) => { reply = promise; } });
    return reply ? (await reply).text() : undefined;
  };
  return { caches, request, fetched, setOnline: (value) => { online = value; } };
}

test('a contract asked for under a new ?v= is fetched, not answered by an older saved copy', async () => {
  const worker = loadWorker();
  const shell = await worker.caches.open('4212-shell-b2');
  await shell.put(new URL('lycoming-io320-b1a-contract.json', SCOPE).href, new Response('old contract'));
  const body = await worker.request('lycoming-io320-b1a-contract.json?v=87d15539c601');
  assert.equal(body, `network ${SCOPE}lycoming-io320-b1a-contract.json?v=87d15539c601`);
});

test('the versioned copy is then saved under its full address and served from the device', async () => {
  const worker = loadWorker();
  await worker.request('lycoming-io320-b1a-contract.json?v=87d15539c601');
  worker.setOnline(false);
  const body = await worker.request('lycoming-io320-b1a-contract.json?v=87d15539c601');
  assert.equal(body, `network ${SCOPE}lycoming-io320-b1a-contract.json?v=87d15539c601`);
  assert.equal(worker.fetched.length, 1, 'the second request was answered from the device, without trying the network');
});

test('offline, a versioned request with no exact copy falls back to the copy saved at install', async () => {
  const worker = loadWorker({ online: false });
  const shell = await worker.caches.open('4212-shell-b2');
  await shell.put(new URL('lycoming-io320-b1a-contract.json', SCOPE).href, new Response('installed contract'));
  assert.equal(await worker.request('lycoming-io320-b1a-contract.json?v=87d15539c601'), 'installed contract');
});

test('a build file asked for without a query is served from the saved copy, with no network request', async () => {
  const worker = loadWorker();
  const shell = await worker.caches.open('4212-shell-b2');
  await shell.put(new URL('lycoming-io320-b1a-contract.json', SCOPE).href, new Response('installed contract'));
  assert.equal(await worker.request('lycoming-io320-b1a-contract.json'), 'installed contract');
  assert.deepEqual(worker.fetched, []);
});

test('other files of the site are saved the first time and then served from the device', async () => {
  const worker = loadWorker();
  const first = await worker.request('lesson-media/figure.webp');
  worker.setOnline(false);
  assert.equal(await worker.request('lesson-media/figure.webp'), first);
});
