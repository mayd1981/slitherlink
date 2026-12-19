'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML_PATH = path.join(__dirname, '..', 'Slitherlink.html');

function sources() {
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const core = html.match(/<script id="core">([\s\S]*?)<\/script>/);
  const worker = html.match(/<script id="worker" type="text\/plain">([\s\S]*?)<\/script>/);
  assert.ok(core, 'core script exists');
  assert.ok(worker, 'embedded worker exists');
  return { html, core: core[1], worker: worker[1] };
}

function runWorker(source, request) {
  const messages = [];
  const context = { console, postMessage: (message) => messages.push(message) };
  context.self = context;
  vm.createContext(context);
  vm.runInContext(source.core, context, { filename: 'Slitherlink.core.js' });
  vm.runInContext(source.worker, context, { filename: 'Slitherlink.worker.js' });
  assert.equal(typeof context.self.onmessage, 'function');
  context.self.onmessage({ data: request });
  assert.equal(messages.length, 1);
  return { C: context.SlitherlinkCore, message: messages[0] };
}

test('worker rejects an unsupported size with its request ID', () => {
  const source = sources();
  const { message } = runWorker(source, { requestId: 'bad-1', size: 1, seed: 1 });
  assert.equal(message.requestId, 'bad-1');
  assert.equal(message.ok, false);
  assert.equal(typeof message.error, 'string');
});

test('worker generates a unique 5x5 puzzle', () => {
  const source = sources();
  const { C, message } = runWorker(source, { requestId: 'game-7', size: 5, seed: 11 });
  assert.equal(message.requestId, 'game-7');
  assert.equal(message.ok, true);
  const puzzle = message.puzzle;
  assert.equal(puzzle.size, 5);
  const g = C.createGeometry(5);
  const proof = C.countSolutions(g, puzzle.clues, 2, 500000);
  assert.equal(proof.count, 1);
  assert.equal(proof.complete, true);
  const edges = Array.from(puzzle.solution, (value) => value ? C.LINE : C.EMPTY);
  assert.equal(C.isSolved(g, puzzle.clues, edges), true);
});

test('workflow is embedded and has persistence, dialog, and win hooks', () => {
  const source = sources();
  assert.match(source.html, /slitherlink\.game\.v1/);
  assert.match(source.html, /requestId/);
  assert.match(source.html, /FALLBACK_PUZZLES/);
  assert.match(source.html, /function showOverlay/);
  assert.match(source.html, /function checkWin/);
  assert.match(source.html, /new Blob/);
  assert.doesNotMatch(source.worker, /importScripts/);
});
