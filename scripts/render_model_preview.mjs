// Re-renders a model's Explore gallery preview from its current registered GLB, so the menu tile shows the model the learner opens.
//
//   node scripts/render_model_preview.mjs <model-id> [--view x,y,z] [--record]
//
// Needs the model file restored locally (python scripts/fetch_drive_assets.py). Renders the GLB in headless Chromium with three.js
// (the same loader and meshopt decoder as the app), on a transparent background, with the flow-helper overlays hidden. The view is
// a direction in glTF axes (+X forward, +Y up, +Z the engine's right): the default looks from the front right, a little above,
// like the existing engine previews; sources.json can keep one per model as previews.items.<id>.render_view. The render is cropped
// to the model with a small margin and written to scripts/thumbnail_sources/<path>, then scripts/build_thumbnails.py makes the
// 640 px preview. --record writes the model's new model_version into web/thumbnails/sources.json, which
// scripts/test_thumbnails.mjs checks against the registry.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { chromium } from '@playwright/test';
import { modelVersion } from './model-version.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const id = args.find((arg) => !arg.startsWith('--'));
const record = args.includes('--record');
const viewArg = args.includes('--view') ? args[args.indexOf('--view') + 1] : undefined;
if (!id) throw new Error('usage: node scripts/render_model_preview.mjs <model-id> [--view x,y,z] [--record]');

const models = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/models.json'), 'utf8'));
const model = models.find((entry) => entry.id === id);
if (!model) throw new Error(`no registered model "${id}"`);
const sourcesPath = path.join(ROOT, 'web/thumbnails/sources.json');
const thumbnails = JSON.parse(fs.readFileSync(sourcesPath, 'utf8'));
const item = thumbnails.previews.items[id];
if (!item || item.kind !== 'render') throw new Error(`${id}: its preview in sources.json is not a render`);
const view = viewArg ? viewArg.split(',').map(Number) : item.render_view ?? [0.45, 0.45, 1];

// The first registered source with a local file: the GLB the app ships, restored from Drive.
const local = (model.sources || []).map((source) => source.localUrl).filter(Boolean)
  .map((url) => path.join(ROOT, 'web', url.replace(/^\.\//, '').split('?')[0])).find((file) => fs.existsSync(file));
if (!local) throw new Error(`${id}: no local model file; run python scripts/fetch_drive_assets.py first`);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'model-preview-'));
const glb = path.join(temp, 'model.glb');
fs.writeFileSync(glb, local.endsWith('.gz') ? zlib.gunzipSync(fs.readFileSync(local)) : fs.readFileSync(local));

const SIZE = 1600;
const page = `<!doctype html><html><body style="margin:0;background:transparent">
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(${SIZE}, ${SIZE}); renderer.setPixelRatio(1); renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.NeutralToneMapping; document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(1.5, 2.5, 2); scene.add(sun);
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/model.glb');
gltf.scene.traverse((object) => { if (object.userData && object.userData.motion_helper) object.visible = false; });
scene.add(gltf.scene);
const box = new THREE.Box3();
gltf.scene.traverse((object) => { if (object.isMesh && object.visible) box.expandByObject(object); });
const centre = box.getCenter(new THREE.Vector3()), radius = box.getSize(new THREE.Vector3()).length() / 2;
const camera = new THREE.PerspectiveCamera(26, 1, radius / 100, radius * 20);
camera.position.copy(centre).addScaledVector(new THREE.Vector3(...${JSON.stringify(view)}).normalize(), radius / Math.sin(THREE.MathUtils.degToRad(13)));
camera.lookAt(centre); renderer.render(scene, camera);
// Crop to the drawn model with an 8 % margin, square, at 800 px.
const copy = document.createElement('canvas'); copy.width = copy.height = ${SIZE};
const context = copy.getContext('2d'); context.drawImage(renderer.domElement, 0, 0);
const { data } = context.getImageData(0, 0, ${SIZE}, ${SIZE});
let [x0, y0, x1, y1] = [${SIZE}, ${SIZE}, 0, 0];
for (let y = 0; y < ${SIZE}; y += 1) for (let x = 0; x < ${SIZE}; x += 1) if (data[(y * ${SIZE} + x) * 4 + 3] > 8) {
  x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
}
if (x1 <= x0) throw new Error('nothing was drawn');
const side = Math.round(Math.max(x1 - x0, y1 - y0) * 1.08);
const out = document.createElement('canvas'); out.width = out.height = 800;
out.getContext('2d').drawImage(copy, x0 - (side - (x1 - x0)) / 2, y0 - (side - (y1 - y0)) / 2, side, side, 0, 0, 800, 800);
window.result = out.toDataURL('image/png');
</script></body></html>`;

const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.glb': 'model/gltf-binary', '.html': 'text/html' };
const server = http.createServer((request, response) => {
  const url = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  const file = url === '/' ? null : url === '/model.glb' ? glb
    : url.startsWith('/three/') ? path.join(ROOT, 'node_modules/three', url.slice('/three/'.length)) : undefined;
  if (file === null) { response.writeHead(200, { 'Content-Type': 'text/html' }); response.end(page); return; }
  if (!file || !file.startsWith(file === glb ? temp : path.join(ROOT, 'node_modules/three')) || !fs.existsSync(file)) { response.writeHead(404); response.end(); return; }
  response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const tab = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
  const errors = [];
  tab.on('pageerror', (error) => errors.push(error.message));
  await tab.goto(`http://127.0.0.1:${server.address().port}/`);
  await tab.waitForFunction(() => window.result || null, null, { timeout: 300_000 }).catch(() => { throw new Error(`render failed: ${errors.join('; ') || 'timed out'}`); });
  const png = Buffer.from((await tab.evaluate(() => window.result)).split(',')[1], 'base64');
  const pngPath = path.join(temp, 'render.png');
  fs.writeFileSync(pngPath, png);
  const target = path.join(ROOT, 'scripts/thumbnail_sources', item.path);
  execFileSync('python3', ['-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).save(sys.argv[2], "WEBP", quality=90, method=6)', pngPath, target]);
  console.log(`wrote ${path.relative(ROOT, target)} from ${path.relative(ROOT, local)}`);
} finally {
  await browser.close();
  server.close();
  fs.rmSync(temp, { recursive: true, force: true });
}
execFileSync('python3', [path.join(ROOT, 'scripts/build_thumbnails.py'), '--only', id], { stdio: 'inherit', cwd: ROOT });
const version = modelVersion(model);
if (record) {
  item.model_version = version;
  fs.writeFileSync(sourcesPath, `${JSON.stringify(thumbnails, null, 2)}\n`);
  console.log(`recorded model_version ${version} for ${id} in web/thumbnails/sources.json`);
} else {
  console.log(`look at web/model-previews/${id}.webp, then record model_version "${version}" (or run again with --record)`);
}
