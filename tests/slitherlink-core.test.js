'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML_PATH = path.join(__dirname, '..', 'Slitherlink.html');

function harness() {
  assert.ok(fs.existsSync(HTML_PATH), 'Slitherlink.html exists');
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const match = html.match(/<script id="core">([\s\S]*?)<\/script>/);
  assert.ok(match, 'inline core script exists');
  const context = {};
  vm.createContext(context);
  vm.runInContext(match[1], context, { filename: 'Slitherlink.core.js' });
  const C = context.SlitherlinkCore;
  assert.ok(C, 'SlitherlinkCore is exported');

  function toEdges(mask) {
    return Array.from(mask, (value) => value ? C.LINE : C.EMPTY);
  }

  function lines(g, ids) {
    const edges = new Array(g.edgeCount).fill(C.EMPTY);
    for (const id of ids) edges[id] = C.LINE;
    return edges;
  }

  return { C, toEdges, lines };
}

test('geometry indexes horizontal and vertical edges', () => {
  const { C } = harness();
  const g = C.createGeometry(2);
  assert.equal(g.size, 2);
  assert.equal(g.horizontalCount, 6);
  assert.equal(g.edgeCount, 12);
  assert.equal(g.vertexCount, 9);
  assert.deepEqual(Array.from(g.cellEdges[0]), [0, 7, 2, 6]);
  assert.deepEqual(Array.from(g.vertexEdges[0]), [0, 6]);
  assert.equal(g.edges[0].orientation, 'h');
  assert.equal(g.edges[0].a, 0);
  assert.equal(g.edges[0].b, 1);
  assert.deepEqual({ ...g.edges[0].midpoint }, { x: 0.5, y: 0 });
  assert.equal(g.edges[6].orientation, 'v');
  assert.equal(g.edges[6].a, 0);
  assert.equal(g.edges[6].b, 3);
  assert.deepEqual({ ...g.edges[6].midpoint }, { x: 0, y: 0.5 });
});

test('isSolved accepts one closed loop and optional crosses', () => {
  const { C, lines } = harness();
  const g = C.createGeometry(2);
  const outer = lines(g, [0, 1, 4, 5, 6, 8, 9, 11]);
  assert.equal(C.isSolved(g, [2, 2, 2, 2], outer), true);
  outer[2] = C.CROSS;
  assert.equal(C.isSolved(g, [2, 2, 2, 2], outer), true);
  assert.equal(C.isSolved(g, [1, 2, 2, 2], outer), false);
});

test('isSolved rejects open, branched, and multiple loops', async (t) => {
  const { C, lines } = harness();

  await t.test('open path', () => {
    const g = C.createGeometry(2);
    assert.equal(C.isSolved(g, [null, null, null, null], lines(g, [0, 1])), false);
  });

  await t.test('branched path', () => {
    const g = C.createGeometry(2);
    assert.equal(C.isSolved(g, [null, null, null, null], lines(g, [2, 3, 7])), false);
  });

  await t.test('multiple loops', () => {
    const g = C.createGeometry(3);
    const edges = lines(g, [...g.cellEdges[0], ...g.cellEdges[8]]);
    assert.equal(C.isSolved(g, new Array(9).fill(null), edges), false);
  });

  await t.test('empty board', () => {
    const g = C.createGeometry(2);
    assert.equal(C.isSolved(g, [null, null, null, null], new Array(g.edgeCount).fill(C.EMPTY)), false);
  });
});

test('getConflicts reports impossible cells and vertices', async (t) => {
  const { C, lines } = harness();

  await t.test('too many lines for a clue', () => {
    const g = C.createGeometry(1);
    const conflicts = C.getConflicts(g, [3], lines(g, [0, 1, 2, 3]));
    assert.deepEqual(Array.from(conflicts.cells), [0]);
    assert.deepEqual(Array.from(conflicts.vertices), []);
  });

  await t.test('clue is no longer reachable', () => {
    const g = C.createGeometry(1);
    const edges = new Array(g.edgeCount).fill(C.EMPTY);
    edges[0] = C.CROSS;
    edges[3] = C.CROSS;
    const conflicts = C.getConflicts(g, [3], edges);
    assert.deepEqual(Array.from(conflicts.cells), [0]);
  });

  await t.test('vertex degree above two', () => {
    const g = C.createGeometry(2);
    const conflicts = C.getConflicts(g, new Array(4).fill(null), lines(g, [2, 3, 7]));
    assert.deepEqual(Array.from(conflicts.cells), []);
    assert.deepEqual(Array.from(conflicts.vertices), [4]);
  });
});

test('getConflicts allows an incomplete but still possible state', () => {
  const { C, lines } = harness();
  const g = C.createGeometry(1);
  const conflicts = C.getConflicts(g, [2], lines(g, [0]));
  assert.deepEqual(Array.from(conflicts.cells), []);
  assert.deepEqual(Array.from(conflicts.vertices), []);
});
