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

function assertUniquePuzzle(C, toEdges, puzzle) {
  const g = C.createGeometry(puzzle.size);
  const proof = C.countSolutions(g, puzzle.clues, 2, 500000);
  assert.equal(proof.count, 1, 'exactly one solution');
  assert.equal(proof.complete, true, 'uniqueness proof completed within budget');
  assert.equal(C.isSolved(g, puzzle.clues, toEdges(puzzle.solution)), true, 'stored solution satisfies the puzzle');
  assert.ok(puzzle.clues.some((value) => value !== null), 'puzzle has clues');
  assert.ok(puzzle.clues.every((value) => value === null || (value >= 0 && value <= 3)), 'clues are between 0 and 3');
}

test('createRng is deterministic and stays in range', () => {
  const { C } = harness();
  const a = C.createRng(123);
  const b = C.createRng(123);
  const first = [a(), a(), a(), a()];
  const second = [b(), b(), b(), b()];
  assert.deepEqual(first, second);
  assert.ok(first.every((value) => value >= 0 && value < 1));
});

for (const [size, seed] of [[5, 11], [7, 22], [10, 33]]) {
  test(`generatePuzzle ${size}x${size} seed ${seed} is unique and deterministic`, { timeout: 60000 }, () => {
    const { C, toEdges } = harness();
    const options = { seed, maxNodes: 200000, maxAttempts: 8 };
    const puzzle = C.generatePuzzle(size, options);
    assertUniquePuzzle(C, toEdges, puzzle);
    assert.equal(puzzle.seed, seed);
    assert.ok(puzzle.attempts >= 1 && puzzle.attempts <= 8);
    const again = C.generatePuzzle(size, options);
    assert.deepEqual(Array.from(again.clues), Array.from(puzzle.clues));
    assert.deepEqual(Array.from(again.solution), Array.from(puzzle.solution));
  });
}

test('fallbacks are complete and unique', { timeout: 60000 }, () => {
  const { C, toEdges } = harness();
  for (const size of [5, 7, 10]) {
    const puzzle = C.FALLBACK_PUZZLES[size];
    assert.ok(puzzle, `fallback ${size} exists`);
    assert.equal(puzzle.size, size);
    assertUniquePuzzle(C, toEdges, puzzle);
  }
});

test('generatePuzzle rejects unsupported sizes', () => {
  const { C } = harness();
  assert.throws(() => C.generatePuzzle(4), /Invalid grid size/);
});

test('generatePuzzle never returns an unverified puzzle', () => {
  const { C } = harness();
  assert.throws(
    () => C.generatePuzzle(5, { seed: 11, maxNodes: 0, maxAttempts: 1 }),
    /unique|budget|generation/i
  );
});
