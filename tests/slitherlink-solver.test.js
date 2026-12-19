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
  const C = context.SlitherlinkCore;
  function toEdges(mask) {
    return Array.from(mask, (value) => value ? C.LINE : C.EMPTY);
  }
  return { C, toEdges };
}

test('countSolutions proves a unique solution', () => {
  const { C, toEdges } = harness();
  const g = C.createGeometry(2);
  const result = C.countSolutions(g, [2, 2, 2, 2], 2, 100000);
  assert.equal(result.count, 1);
  assert.equal(result.complete, true);
  assert.equal(result.solution.length, g.edgeCount);
  assert.ok(Array.from(result.solution).every((value) => value === 0 || value === 1));
  assert.equal(C.isSolved(g, [2, 2, 2, 2], toEdges(result.solution)), true);
  assert.ok(result.nodes > 0);
});

test('countSolutions stops decisively at the requested limit', () => {
  const { C, toEdges } = harness();
  const g = C.createGeometry(2);
  const clues = [null, null, null, null];
  const two = C.countSolutions(g, clues, 2, 100000);
  assert.equal(two.count, 2);
  assert.equal(two.complete, true);
  assert.equal(C.isSolved(g, clues, toEdges(two.solution)), true);

  const one = C.countSolutions(g, clues, 1, 100000);
  assert.equal(one.count, 1);
  assert.equal(one.complete, true);
});

test('countSolutions reports budget exhaustion', () => {
  const { C } = harness();
  const g = C.createGeometry(2);
  const result = C.countSolutions(g, [2, 2, 2, 2], 2, 0);
  assert.equal(result.count, 0);
  assert.equal(result.complete, false);
  assert.equal(result.nodes, 0);
  assert.equal(result.solution, null);
});

test('countSolutions proves when no loop satisfies the clues', () => {
  const { C } = harness();
  const g = C.createGeometry(1);
  const result = C.countSolutions(g, [0], 2, 100000);
  assert.equal(result.count, 0);
  assert.equal(result.complete, true);
  assert.equal(result.solution, null);
});
