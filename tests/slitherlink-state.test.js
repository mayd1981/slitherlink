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
  return { C, puzzle: C.FALLBACK_PUZZLES[5] };
}

function rawSave(C, state) {
  return JSON.parse(JSON.stringify(C.serializeState(state)));
}

test('createGameState initializes an independent game', () => {
  const { C, puzzle } = harness();
  const state = C.createGameState(puzzle);
  const edgeCount = C.createGeometry(5).edgeCount;
  assert.equal(state.version, 1);
  assert.equal(state.size, 5);
  assert.equal(state.edges.length, edgeCount);
  assert.ok(Array.from(state.edges).every((value) => value === C.EMPTY));
  assert.ok(Array.from(state.hints).every((value) => value === false));
  assert.equal(state.tool, C.LINE);
  assert.equal(state.hintsUsed, 0);
  assert.equal(state.seconds, 0);
  assert.equal(state.done, false);
  assert.equal(state.history.length, 0);
  assert.notEqual(state.clues, puzzle.clues);
  assert.notEqual(state.solution, puzzle.solution);
});

test('toggleEdge and paintEdge apply, replace, and clear marks', () => {
  const { C, puzzle } = harness();
  const state = C.createGameState(puzzle);
  C.toggleEdge(state, 0);
  assert.equal(state.edges[0], C.LINE);
  C.toggleEdge(state, 0);
  assert.equal(state.edges[0], C.EMPTY);
  state.tool = C.CROSS;
  C.toggleEdge(state, 0);
  assert.equal(state.edges[0], C.CROSS);
  state.tool = C.LINE;
  C.toggleEdge(state, 0);
  assert.equal(state.edges[0], C.LINE);
  C.paintEdge(state, 0, C.EMPTY);
  assert.equal(state.edges[0], C.EMPTY);
  C.paintEdge(state, 0, C.CROSS);
  assert.equal(state.edges[0], C.CROSS);
  assert.throws(() => C.paintEdge(state, 999, C.LINE), /edge/i);
  assert.throws(() => C.paintEdge(state, 0, 99), /value/i);
});

test('snapshot commit and undo restore a whole gesture', () => {
  const { C, puzzle } = harness();
  const state = C.createGameState(puzzle);
  assert.equal(C.commitSnapshot(state, C.snapshotState(state)), false);
  const before = C.snapshotState(state);
  C.toggleEdge(state, 0);
  C.paintEdge(state, 1, C.CROSS);
  assert.equal(C.commitSnapshot(state, before), true);
  assert.equal(state.history.length, 1);
  assert.equal(C.undo(state), true);
  assert.equal(state.edges[0], C.EMPTY);
  assert.equal(state.edges[1], C.EMPTY);
  assert.equal(C.undo(state), false);

  const copy = C.snapshotState(state);
  copy.edges[0] = C.LINE;
  assert.equal(state.edges[0], C.EMPTY, 'snapshots do not alias live state');
});

test('applyHint sets and corrects solution edges', () => {
  const { C, puzzle } = harness();
  const state = C.createGameState(puzzle);
  const expected = Array.from(puzzle.solution).findIndex((value) => value === 1);
  assert.equal(C.applyHint(state), expected);
  assert.equal(state.edges[expected], C.LINE);
  assert.equal(state.hints[expected], true);
  assert.equal(state.hintsUsed, 1);

  const correction = C.createGameState(puzzle);
  for (let i = 0; i < correction.edges.length; i++) {
    correction.edges[i] = puzzle.solution[i] ? C.LINE : C.CROSS;
  }
  const wrong = Array.from(puzzle.solution).findIndex((value) => value === 0);
  correction.edges[wrong] = C.LINE;
  assert.equal(C.applyHint(correction), wrong);
  assert.equal(correction.edges[wrong], C.CROSS);
  assert.equal(correction.hintsUsed, 1);
  assert.equal(C.applyHint(correction), null);
  assert.equal(correction.hintsUsed, 1);
});

test('history is capped at 50', () => {
  const { C, puzzle } = harness();
  const state = C.createGameState(puzzle);
  for (let i = 0; i < 55; i++) {
    const before = C.snapshotState(state);
    C.paintEdge(state, 0, i % 2 ? C.CROSS : C.LINE);
    assert.equal(C.commitSnapshot(state, before), true);
  }
  assert.equal(state.history.length, 50);
});

test('serialized history is capped at 20', () => {
  const { C, puzzle } = harness();
  const state = C.createGameState(puzzle);
  for (let i = 0; i < 25; i++) {
    const before = C.snapshotState(state);
    C.paintEdge(state, 0, i % 2 ? C.CROSS : C.LINE);
    C.commitSnapshot(state, before);
  }
  const raw = rawSave(C, state);
  assert.equal(raw.history.length, 20);
});

test('save round-trip restores a game', () => {
  const { C, puzzle } = harness();
  const state = C.createGameState(puzzle);
  const before = C.snapshotState(state);
  C.toggleEdge(state, 0);
  C.paintEdge(state, 1, C.CROSS);
  C.commitSnapshot(state, before);
  state.tool = C.CROSS;
  state.seconds = 123;
  const restored = C.deserializeState(rawSave(C, state));
  assert.ok(restored);
  assert.equal(restored.size, 5);
  assert.equal(restored.tool, C.CROSS);
  assert.equal(restored.seconds, 123);
  assert.equal(restored.done, false);
  assert.deepEqual(Array.from(restored.edges), Array.from(state.edges));
  assert.deepEqual(Array.from(restored.clues), Array.from(state.clues));
  assert.deepEqual(Array.from(restored.solution), Array.from(state.solution));
  assert.equal(restored.history.length, 1);
});

test('save round-trip preserves a solved game', () => {
  const { C, puzzle } = harness();
  const state = C.createGameState(puzzle);
  for (let i = 0; i < state.edges.length; i++) state.edges[i] = puzzle.solution[i] ? C.LINE : C.CROSS;
  state.done = true;
  state.seconds = 99;
  const restored = C.deserializeState(rawSave(C, state));
  assert.ok(restored);
  assert.equal(restored.done, true);
  assert.equal(restored.seconds, 99);
});

test('deserializeState rejects malformed saves', async (t) => {
  const { C, puzzle } = harness();
  const valid = () => rawSave(C, C.createGameState(puzzle));
  const cases = [
    ['null', null],
    ['missing fields', {}],
    ['wrong version', { ...valid(), version: 2 }],
    ['unsupported size', { ...valid(), size: 4 }],
    ['wrong clue length', { ...valid(), clues: [] }],
    ['clue 4', { ...valid(), clues: [4, ...valid().clues.slice(1)] }],
    ['wrong solution length', { ...valid(), solution: [] }],
    ['invalid solution value', { ...valid(), solution: [2, ...valid().solution.slice(1)] }],
    ['solution does not satisfy clues', { ...valid(), solution: valid().solution.map(() => 0) }],
    ['wrong edge length', { ...valid(), edges: [] }],
    ['invalid edge value', { ...valid(), edges: [99, ...valid().edges.slice(1)] }],
    ['wrong hint length', { ...valid(), hints: [] }],
    ['invalid tool', { ...valid(), tool: 99 }],
    ['negative time', { ...valid(), seconds: -1 }],
    ['inconsistent done flag', { ...valid(), done: true }],
    ['malformed history', { ...valid(), history: [{ before: {}, after: {} }] }]
  ];
  for (const [name, raw] of cases) {
    await t.test(name, () => assert.equal(C.deserializeState(raw), null));
  }
});

test('elapsedSeconds uses wall time without negative elapsed intervals', () => {
  const { C } = harness();
  assert.equal(C.elapsedSeconds(10, 1000, 6500), 15);
  assert.equal(C.elapsedSeconds(10, 1000, 500), 10);
  assert.equal(C.elapsedSeconds(10, 1000, 7000), 16);
});
