'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML_PATH = path.join(__dirname, '..', 'Slitherlink.html');

function harness() {
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const match = html.match(/<script id="core">([\s\S]*?)<\/script>/);
  assert.ok(match, 'inline core script exists');
  const context = {};
  vm.createContext(context);
  vm.runInContext(match[1], context, { filename: 'Slitherlink.core.js' });
  return { C: context.SlitherlinkCore, html };
}

test('nextEdge follows straight geometry and stops at boundaries', () => {
  const { C } = harness();
  const g = C.createGeometry(2);
  assert.equal(C.nextEdge(g, 0, 'ArrowRight'), 1);
  assert.equal(C.nextEdge(g, 1, 'ArrowLeft'), 0);
  assert.equal(C.nextEdge(g, 0, 'ArrowDown'), 2);
  assert.equal(C.nextEdge(g, 6, 'ArrowRight'), 7);
  assert.equal(C.nextEdge(g, 0, 'ArrowUp'), 0);
  assert.equal(C.nextEdge(g, 0, 'Unknown'), 0);
});

test('edgeLabel names orientation, position, and state in German', () => {
  const { C } = harness();
  const g = C.createGeometry(2);
  assert.equal(C.edgeLabel(g, 0, C.LINE), 'Horizontale Kante Reihe 1, Spalte 1: Linie');
  assert.equal(C.edgeLabel(g, 6, C.CROSS), 'Vertikale Kante Reihe 1, Spalte 1: Kreuz');
  assert.equal(C.edgeLabel(g, 0, C.EMPTY), 'Horizontale Kante Reihe 1, Spalte 1: leer');
});

test('board exposes a focusable clue summary', () => {
  const { html } = harness();
  const board = html.match(/<div class="board" id="board"[^>]*>/);
  assert.ok(board, 'board element exists');
  assert.match(board[0], /tabindex="0"/);
  assert.match(board[0], /aria-describedby="clue-summary"/);
  assert.match(html, /id="clue-summary"/);
});

test('board shell uses a hidden SVG and a native edge-button layer', () => {
  const { html } = harness();
  assert.match(html, /id="board"/);
  assert.match(html, /id="tool-line"/);
  assert.match(html, /id="tool-cross"/);
  assert.match(html, /<svg id="board-svg" aria-hidden="true"><\/svg>/);
  assert.match(html, /id="edge-layer"/);
  assert.match(html, /createElement\('button'\)/);
  assert.match(html, /className = 'edge-hit'/);
  assert.match(html, /pointerdown/);
  assert.match(html, /pointermove/);
  assert.match(html, /pointercancel/);
  assert.match(html, /elementFromPoint/);
  assert.match(html, /setPointerCapture/);
});
