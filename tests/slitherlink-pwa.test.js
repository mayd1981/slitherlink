'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const APP_DIR = ROOT;
const HTML_PATH = path.join(APP_DIR, 'Slitherlink.html');

function manifest() {
  return JSON.parse(fs.readFileSync(path.join(APP_DIR, 'manifest.webmanifest'), 'utf8'));
}

function loadServiceWorker(initialCaches) {
  const listeners = {};
  const cacheStore = new Set(initialCaches);
  const deleted = [];
  const installed = [];
  let context;
  const cache = {
    addAll: async (requests) => { installed.push(...requests); },
    match: async () => null,
    put: async () => {},
  };
  const sandbox = {
    console,
    URL,
    Promise,
    location: { origin: 'https://example.test' },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    fetch: async () => null,
    Request: class Request { constructor(url, opts) { this.url = url; this.opts = opts; } },
    Response: class Response {},
    caches: {
      keys: async () => Array.from(cacheStore),
      open: async () => cache,
      delete: async (key) => { deleted.push(key); cacheStore.delete(key); return true; },
    },
    importScripts: (file) => {
      assert.equal(file, 'version.js');
      vm.runInContext(fs.readFileSync(path.join(APP_DIR, file), 'utf8'), context, { filename: file });
    },
  };
  sandbox.self = sandbox;
  context = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(APP_DIR, 'sw.js'), 'utf8'), context, { filename: 'sw.js' });
  return { listeners, deleted, cacheStore, installed, version: sandbox.SLITHERLINK_VERSION };
}

function runRegistration(protocol) {
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const match = html.match(/<script id="pwa">([\s\S]*?)<\/script>/);
  assert.ok(match, 'inline PWA registration exists');
  const calls = [];
  const listeners = {};
  const context = {
    navigator: { serviceWorker: { register: (url) => { calls.push(url); return Promise.resolve(); } } },
    location: { protocol },
    window: { addEventListener: (type, fn) => { listeners[type] = fn; } },
  };
  vm.createContext(context);
  vm.runInContext(match[1], context);
  if (listeners.load) listeners.load();
  return { calls, listeners };
}

test('manifest names the standalone Slitherlink app and its exact start URL', () => {
  const data = manifest();
  assert.equal(data.name, 'Slitherlink');
  assert.equal(data.short_name, 'Slitherlink');
  assert.equal(data.lang, 'de');
  assert.equal(data.start_url, './Slitherlink.html');
  assert.equal(data.scope, './');
  assert.equal(data.id, './Slitherlink.html');
  assert.equal(data.display, 'standalone');
  assert.ok(fs.statSync(path.join(APP_DIR, data.start_url)).isFile());
});

test('all manifest icons exist and PNG dimensions match their declarations', () => {
  const data = manifest();
  const icons = new Map(data.icons.map((icon) => [icon.src, icon]));
  for (const [file, size, purpose] of [
    ['icons/icon-192.png', 192, 'any'],
    ['icons/icon-512.png', 512, 'any'],
    ['icons/icon-maskable-512.png', 512, 'maskable'],
  ]) {
    const src = './' + file;
    const icon = icons.get(src);
    assert.ok(icon, `${src} is declared`);
    assert.equal(icon.sizes, `${size}x${size}`);
    assert.equal(icon.purpose, purpose);
    const png = fs.readFileSync(path.join(APP_DIR, file));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
  assert.ok(icons.has('./icons/icon.svg'));
  assert.match(fs.readFileSync(path.join(APP_DIR, 'icons', 'icon.svg'), 'utf8'), /<svg/);
});

test('service worker precaches only existing app files', async () => {
  const sw = loadServiceWorker([]);
  assert.equal(sw.version.v, '1.0.1');
  assert.equal(sw.version.date, '2026-12-20');
  let pending;
  sw.listeners.install({ waitUntil: (promise) => { pending = promise; } });
  await pending;
  const files = sw.installed.map((request) => request.url);
  for (const required of [
    './', './index.html', './Slitherlink.html', './manifest.webmanifest', './version.js',
    './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
  ]) assert.ok(files.includes(required), `${required} is precached`);
  for (const file of files) {
    assert.doesNotMatch(file, /\.\.\//);
    assert.doesNotMatch(file, /^https?:/);
    const stat = fs.statSync(path.join(APP_DIR, file));
    if (file === './') assert.ok(stat.isDirectory(), 'root entry is the directory index');
    else assert.ok(stat.isFile(), `${file} is a file`);
  }
});

test('service worker deletes only its own old caches', async () => {
  const current = 'slitherlink-1.0.1';
  const ownOld = 'slitherlink-0.9.0';
  const foreign = ['sudokumay-1.1.5', 'another-app-1.0.0'];
  const sw = loadServiceWorker([current, ownOld, ...foreign]);
  let pending;
  sw.listeners.activate({ waitUntil: (promise) => { pending = promise; } });
  await pending;
  assert.deepEqual(sw.deleted, [ownOld]);
  assert.ok(sw.cacheStore.has(current));
  for (const key of foreign) assert.ok(sw.cacheStore.has(key), `${key} survives`);
});

test('registration is relative and skipped for file URLs', async () => {
  const https = runRegistration('https:');
  assert.equal(typeof https.listeners.load, 'function');
  assert.deepEqual(https.calls, ['./sw.js']);
  const file = runRegistration('file:');
  assert.equal(file.listeners.load, undefined);
  assert.deepEqual(file.calls, []);
});
