# Slitherlink Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a touch-friendly, uniquely generated Slitherlink game as a standalone installable offline PWA without changing Sudoku.

**Architecture:** One `Slitherlink.html` contains inline CSS, a DOM-free core script, the UI, and an embedded worker script. The main thread and a Blob worker share the same core source; a separate manifest, versioned service worker, and icons provide an isolated `/` PWA scope. Pure core functions are extracted and tested with `node:test` and `vm`.

**Tech Stack:** Vanilla HTML/CSS/JavaScript, inline SVG, Pointer Events, Blob Web Worker, localStorage, Service Worker, `node:test`; Playwright and local Edge/Chromium for development-only browser checks.

**Spec:** `docs/superpowers/specs/2026-12-19-slitherlink-design.md`

## Global Constraints

- The complete game is in `Slitherlink.html`; no external runtime scripts, styles, fonts, images, libraries, or network APIs.
- Root `index.html`, `sudoku.html`, `manifest.webmanifest`, `sw.js`, `version.js`, and Sudoku icons remain unchanged.
- Sizes are exactly 5×5, 7×7, and 10×10; every delivered puzzle has exactly one solution and no clue 4.
- Empty and cross both mean “not in the loop” for solving and uniqueness.
- Themes are `hell`, `violett`, `ozean`, `wald` (light), and `dunkel`, `abendrot`, `mitternacht` (dark).
- Text contrast is at least 4.5:1; essential UI/grid/line contrast is at least 3:1; reduced motion is respected.
- The service worker uses only the `slitherlink-` cache prefix and the `/` scope.
- Runtime needs no build step or package install. Browser tooling is development-only.

## Review Focus

- **False wins from open, branched, or multiple loops:** Task 1 pins `isSolved rejects open, branched, and multiple loops`; Task 9 solves a real puzzle through the UI.
- **A budget-limited solver being mistaken for a uniqueness proof:** Task 2 pins `countSolutions reports budget exhaustion`; Task 3 independently re-solves every generated size and fallback.
- **Ambiguous or scrolling touch input on a 360-pixel 10×10 board:** Task 6 implements captured pointer gestures; Task 9 measures targets and performs touch tap/drag without page scroll.
- **Corrupt or incompatible local saves preventing startup:** Task 4 pins `deserializeState rejects malformed saves` and round-trips valid state.
- **The new worker replacing Sudoku’s root registration or deleting its caches:** Task 8 checks scope/cache isolation; Task 9 runs both apps offline in one browser context.

**Test harness convention:** Each `slitherlink-*.test.js` file reads `Slitherlink.html`, extracts `<script id="core">…</script>`, evaluates it in a fresh `vm` context, and sets `C=context.SlitherlinkCore`. Shared local helpers are `toEdges(mask)` (1→`C.LINE`, 0→`C.EMPTY`) and `lines(g,ids)` (an EMPTY edge array with the listed IDs set to LINE). Normalize cross-realm arrays with `Array.from` before strict deep comparisons.

### Task 1: Core geometry and rule validation

**Files:**
- Create: `Slitherlink.html`
- Test: `tests/slitherlink-core.test.js`

**Interfaces:**
- Consumes: none.
- Produces: `globalThis.SlitherlinkCore` from `<script id="core">`; constants `UNKNOWN=-1`, `EMPTY=0`, `LINE=1`, `CROSS=2`; `createGeometry(size)`, `getConflicts(geometry, clues, edges)`, `isSolved(geometry, clues, edges)`.
- `createGeometry` returns `{size, horizontalCount, edgeCount, vertexCount, edges, cellEdges, vertexEdges}`. Horizontal IDs are `r*size+c`; vertical IDs start at `horizontalCount` and use `r*(size+1)+c`. `edges[id]` contains `{id,orientation,row,col,a,b,midpoint:{x,y}}`; `cellEdges` order is top/right/bottom/left.

- [ ] **Step 1: Write failing geometry and rule tests**

```js
const g = C.createGeometry(2);
const outer = lines(g, [0,1,4,5,6,8,9,11]);
assert.equal(g.edgeCount, 12);
assert.deepEqual(Array.from(g.cellEdges[0]), [0, 7, 2, 6]);
assert.deepEqual(Array.from(g.vertexEdges[0]), [0, 6]);
// Outer 2×2 loop: [0,1,4,5,6,8,9,11], clues [2,2,2,2].
assert.equal(C.isSolved(g, [2,2,2,2], outer), true);
outer[2] = C.CROSS;
assert.equal(C.isSolved(g, [2,2,2,2], outer), true);
```

Add tests named `isSolved rejects open, branched, and multiple loops` and `getConflicts reports impossible cells and vertices`. Use two disjoint cell loops in a 3×3 geometry for the multiple-loop case and edges `[2,3,7]` around vertex 4 for degree 3.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/slitherlink-core.test.js`
Expected: FAIL because `Slitherlink.html` and `SlitherlinkCore` do not exist.

- [ ] **Step 3: Implement the DOM-free core in `Slitherlink.html`**

Add the exact constants and signatures above. Validate non-empty connectivity, every used vertex having degree 2, and exact non-null clues. Report sorted unique cell/vertex conflict indices; treat empty and cross as absent for a win.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/slitherlink-core.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Slitherlink.html tests/slitherlink-core.test.js
git commit -m "feat: Slitherlink-Geometrie und Regelprüfung"
```

### Task 2: Budgeted uniqueness solver

**Files:**
- Modify: `Slitherlink.html`
- Test: `tests/slitherlink-solver.test.js`

**Interfaces:**
- Consumes: Task 1 geometry and rule functions.
- Produces: `countSolutions(geometry, clues, limit=2, maxNodes=100000)` returning `{count, complete, nodes, solution}`. `solution` is the first edge array of `0/1` values or `null`. `complete=false` means the node budget prevented a decisive result; reaching `limit` is decisive.

- [ ] **Step 1: Write failing solver tests**

```js
const g = C.createGeometry(2);
const unique = C.countSolutions(g, [2,2,2,2], 2, 100000);
assert.equal(unique.count, 1);
assert.equal(unique.complete, true);
assert.equal(C.isSolved(g, [2,2,2,2], toEdges(unique.solution)), true);
assert.equal(C.countSolutions(g, [null,null,null,null], 2, 100000).count, 2);
assert.equal(C.countSolutions(g, [2,2,2,2], 2, 0).complete, false);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/slitherlink-solver.test.js`
Expected: FAIL because `countSolutions` is undefined.

- [ ] **Step 3: Implement `countSolutions`**

Use backtracking with cell bounds, vertex degree propagation, and Task 1’s single-loop validation at complete assignments. Reject a closed proper subloop during search as soon as it cannot be part of the final single loop. Stop at `limit`; never set `complete=true` after budget exhaustion.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/slitherlink-solver.test.js tests/slitherlink-core.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Slitherlink.html tests/slitherlink-solver.test.js
git commit -m "feat: Slitherlink-Solver mit Eindeutigkeitsnachweis"
```

### Task 3: Seeded generator and verified fallbacks

**Files:**
- Modify: `Slitherlink.html`
- Test: `tests/slitherlink-generator.test.js`

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces: `createRng(seed)` returning a deterministic function in `[0,1)`; `generatePuzzle(size, options={})` returning `{size,clues,solution,seed,attempts}`; `FALLBACK_PUZZLES` with entries for 5, 7, and 10, each `{size,clues,solution}`.
- Default bounds: `maxNodes=50000`, `maxAttempts=8`, and target clue counts `{5:14, 7:24, 10:40}`. A target is a stopping goal, not permission to return an unverified puzzle.

- [ ] **Step 1: Write failing deterministic generation tests**

```js
for (const [size, seed] of [[5,11], [7,22], [10,33]]) {
  const p = C.generatePuzzle(size, {seed, maxNodes:200000, maxAttempts:8});
  const proof = C.countSolutions(C.createGeometry(size), p.clues, 2, 500000);
  assert.equal(proof.count, 1);
  assert.equal(proof.complete, true);
  assert.equal(C.isSolved(C.createGeometry(size), p.clues, toEdges(p.solution)), true);
  assert.ok(p.clues.every((x) => x === null || (x >= 0 && x <= 3)));
  assert.deepEqual(p.clues, C.generatePuzzle(size, {seed, maxNodes:200000, maxAttempts:8}).clues);
}
```

Give each size a 60-second test timeout. Add `fallbacks are complete and unique`, checking all three `FALLBACK_PUZZLES` entries with the same assertions.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/slitherlink-generator.test.js`
Expected: FAIL because generator and fallbacks are undefined.

- [ ] **Step 3: Implement the generator**

Start with the outer loop. Apply bounded random complementary two-edge cell flips only when all vertex degrees remain 0/2, the graph remains one loop, and no cell acquires four lines. Derive full clues, reject non-unique full candidates, then shuffle cells and remove a clue only after `countSolutions` proves uniqueness. On budget exhaustion retain the last proven version; after bounded attempts throw rather than return an unverified puzzle. Generate and embed one verified fallback per size.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/slitherlink-generator.test.js tests/slitherlink-solver.test.js`
Expected: PASS within the stated timeouts.

- [ ] **Step 5: Commit**

```bash
git add Slitherlink.html tests/slitherlink-generator.test.js
git commit -m "feat: eindeutige Slitherlink-Rätsel generieren"
```

### Task 4: Game state, undo, hints, timer, and saves

**Files:**
- Modify: `Slitherlink.html`
- Test: `tests/slitherlink-state.test.js`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  - `createGameState(puzzle)` → `{version:1,size,clues,solution,edges,hints,tool,hintsUsed,seconds,done,history}`.
  - `snapshotState(state)` → `{edges,hints,hintsUsed}` copies.
  - `commitSnapshot(state,before)` → boolean; stores `{before,after}` and caps history at 50.
  - `undo(state)` → boolean and restores the latest `before` snapshot.
  - `toggleEdge(state,edgeId)` and `paintEdge(state,edgeId,value)`.
  - `applyHint(state)` → changed edge ID or `null`.
  - `elapsedSeconds(baseSeconds,startedAtMs,nowMs)`.
  - `serializeState(state)` and `deserializeState(data)`; serialization retains at most 20 history entries.

- [ ] **Step 1: Write failing state tests**

```js
assert.equal(C.elapsedSeconds(10, 1000, 6500), 15);
assert.equal(C.elapsedSeconds(10, 1000, 500), 10);
const puzzle = C.FALLBACK_PUZZLES[5];
const state = C.createGameState(puzzle);
const before = C.snapshotState(state);
C.toggleEdge(state, 0);
assert.equal(C.commitSnapshot(state, before), true);
assert.equal(C.undo(state), true);
assert.equal(state.edges[0], C.EMPTY);
assert.equal(C.undo(state), false);
```

Add `applyHint sets and corrects solution edges`, `history is capped at 50`, `serialized history is capped at 20`, `save round-trip restores a game`, and `deserializeState rejects malformed saves`. Malformed cases include wrong array lengths, invalid edge values, an invalid solution, and a solution that does not satisfy the clues.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/slitherlink-state.test.js`
Expected: FAIL because state functions are undefined.

- [ ] **Step 3: Implement state transitions and validation**

`toggleEdge` clears an edge already matching `state.tool`, otherwise applies the tool. `applyHint` chooses the lowest-ID edge whose line presence differs from `solution`, sets it to `LINE` or `CROSS`, marks it as hinted, and increments `hintsUsed` once. Validate every persisted array and snapshot before restoring.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/slitherlink-state.test.js tests/slitherlink-generator.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Slitherlink.html tests/slitherlink-state.test.js
git commit -m "feat: Slitherlink-Spielstand und Undo"
```

### Task 5: Responsive HTML shell and seven themes

**Files:**
- Modify: `Slitherlink.html`
- Test: `tests/slitherlink-themes.test.js`

**Interfaces:**
- Consumes: existing core script.
- Produces: `C.THEMES` with exactly the seven global-constraint keys and boolean `dark`; each has `label` and `colors` tokens `bg,panel,text,muted,grid,dot,line,cross,accent,onAccent,accentSoft,error,errorSoft,hint,focus,border`.
- UI IDs: `board`, `tool-line`, `tool-cross`, `undo`, `hint`, `rules`, `size`, `theme`, `new-game`, `timer`, `hints-used`, `overlay`, `live`.

- [ ] **Step 1: Write failing theme and shell tests**

```js
assert.deepEqual(Object.keys(C.THEMES), ['hell','violett','ozean','wald','dunkel','abendrot','mitternacht']);
assert.deepEqual(Object.keys(C.THEMES).filter((k) => C.THEMES[k].dark), ['dunkel','abendrot','mitternacht']);
assert.match(html, /<html lang="de">/);
assert.match(html, /<title>Slitherlink<\/title>/);
assert.doesNotMatch(html, /<script[^>]+src=/);
assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"/);
```

For every theme assert text pairs `text/panel`, `muted/panel`, `muted/bg`, `onAccent/accent`, `error/errorSoft`, and `text/accentSoft` are ≥4.5:1. Assert `grid,dot,line,cross,accent,error,hint,focus,border` against `panel` are ≥3:1 and `accentSoft/panel` is ≥1.5:1.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/slitherlink-themes.test.js`
Expected: FAIL because `C.THEMES` and the shell are absent.

- [ ] **Step 3: Implement the shell, CSS, and theme selector**

Use a max-width single-column layout, square responsive board, at least 44-pixel normal buttons, visible focus, and reduced-motion rules. `applyTheme(key)` sets all CSS tokens, `data-theme`, `colorScheme`, and theme-color metadata. Save to `slitherlink.theme`; initially use the saved value or system dark mode (`dunkel`) / light mode (`hell`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/slitherlink-themes.test.js tests/slitherlink-core.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Slitherlink.html tests/slitherlink-themes.test.js
git commit -m "feat: Slitherlink-Oberfläche mit sieben Themes"
```

### Task 6: SVG board and pointer/keyboard input

**Files:**
- Modify: `Slitherlink.html`
- Test: `tests/slitherlink-input.test.js`

**Interfaces:**
- Consumes: Tasks 1 and 4–5.
- Produces: `nextEdge(geometry,edgeId,arrowKey)` returning the nearest midpoint in that direction or the original ID at a boundary; `edgeLabel(geometry,edgeId,state)` returning exact German labels such as `Horizontale Kante Reihe 1, Spalte 1: Linie` (`leer`, `Linie`, `Kreuz`).
- Board DOM: an inline SVG plus positioned `<button class="edge-hit" data-edge="…">` elements over it; SVG artwork is aria-hidden and buttons carry the accessible names.

- [ ] **Step 1: Write failing input-helper and DOM tests**

```js
const g = C.createGeometry(2);
assert.equal(C.nextEdge(g, 0, 'ArrowRight'), 1);
assert.equal(C.nextEdge(g, 1, 'ArrowLeft'), 0);
assert.equal(C.nextEdge(g, 0, 'ArrowUp'), 0);
assert.equal(C.edgeLabel(g, 0, C.LINE), 'Horizontale Kante Reihe 1, Spalte 1: Linie');
assert.match(html, /id="board"/);
assert.match(html, /id="tool-line"/);
assert.match(html, /id="tool-cross"/);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/slitherlink-input.test.js`
Expected: FAIL because helpers and board controls are absent.

- [ ] **Step 3: Implement rendering and gestures**

Render dots, clues, lines, crosses, hint markers, conflicts, and focus from state; errors also use an outline or symbol, not color alone. Use roving `tabindex`. Size hit targets to `clamp(24px, 90% of a grid cell, 44px)` without overlapping adjacent edge targets. On pointer-down snapshot state, choose `EMPTY` if the edge already has the active tool and otherwise the tool, then paint; pointer-move paints the same value into newly hit edges using `elementFromPoint`; pointer-up commits one snapshot. Pointer-cancel restores the snapshot. Capture the pointer and set `touch-action:none` only on the board. Keyboard: arrows, Enter/Space, `L`, `X`, Delete/Backspace, `Ctrl/Cmd+Z`, and `H`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/slitherlink-input.test.js tests/slitherlink-state.test.js`
Expected: PASS. Real touch/drag verification remains Task 9.

- [ ] **Step 5: Commit**

```bash
git add Slitherlink.html tests/slitherlink-input.test.js
git commit -m "feat: Slitherlink-Brett mit Touch und Tastatur"
```

### Task 7: Worker generation and complete game workflow

**Files:**
- Modify: `Slitherlink.html`
- Test: `tests/slitherlink-workflow.test.js`

**Interfaces:**
- Consumes: Tasks 1–6.
- Produces: `<script id="worker" type="text/plain">` accepting `{requestId,size,seed}` and posting `{requestId,ok:true,puzzle}` or `{requestId,ok:false,error}`.
- Main storage key is exactly `slitherlink.game.v1`; `startNewGame(size)` terminates stale workers and ignores stale `requestId` responses.

- [ ] **Step 1: Write failing worker/workflow tests**

Extract and evaluate the core plus worker source in `vm`. Assert invalid size 1 posts `ok:false`; size 5 with seed 11 posts `ok:true` and a puzzle that passes Task 3’s uniqueness assertions. Statically assert the HTML contains `slitherlink.game.v1`, `requestId`, `FALLBACK_PUZZLES`, `showOverlay`, and `checkWin`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/slitherlink-workflow.test.js`
Expected: FAIL because worker and workflow are absent.

- [ ] **Step 3: Implement generation and game lifecycle**

Create the worker from a Blob containing the exact core script text followed by worker script text. Show a busy dialog, terminate outdated requests, and use the verified size fallback on worker/generation failure. Implement `Date.now()` timer start/sync/stop, saves on mutations and every five seconds, and save/load startup that resumes saved seconds without adding time while the app was closed. Add new-game confirmation, rules/install help, focus-trapped dialogs, hint/undo rendering, and automatic win detection with time and hint count.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/slitherlink-workflow.test.js tests/slitherlink-state.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Slitherlink.html tests/slitherlink-workflow.test.js
git commit -m "feat: vollständiger Slitherlink-Spielablauf"
```

### Task 8: Isolated installable offline PWA

**Files:**
- Create: `manifest.webmanifest`, `sw.js`, `version.js`
- Create: `icons/icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`
- Modify: `Slitherlink.html`
- Test: `tests/slitherlink-pwa.test.js`

**Interfaces:**
- Consumes: completed HTML app.
- Produces: manifest values `name/short_name="Slitherlink"`, `lang="de"`, `start_url="./Slitherlink.html"`, `scope="./"`, `id="./Slitherlink.html"`, `display="standalone"`; `self.SLITHERLINK_VERSION={v:"1.0.0",date:"2026-12-19"}`; cache prefix `slitherlink-`.

- [ ] **Step 1: Write failing manifest, icon, and worker tests**

Assert every manifest icon exists and PNG IHDR dimensions match 192/512. Evaluate `sw.js` in `vm` as in `tests/pwa.test.js`; assert all precache URLs exist locally, no `../` URL is present, current cache survives activation, own old caches are deleted, and `sudokumay-1.1.5` plus unrelated caches survive. Assert HTML registration uses `./sw.js` and is skipped for `file:`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/slitherlink-pwa.test.js`
Expected: FAIL because PWA files do not exist.

- [ ] **Step 3: Implement manifest, icons, version, and service worker**

Draw an original loop icon with a safe maskable zone; generate PNGs locally with Pillow or ImageMagick. Precache only existing files at repository root. Use cache-with-background-update fetch behavior and delete only own outdated caches. Register relatively from `Slitherlink.html` only under HTTP(S).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/slitherlink-pwa.test.js tests/pwa.test.js`
Expected: PASS for both new and existing worker tests.

- [ ] **Step 5: Commit**

```bash
git add .
git commit -m "feat: Slitherlink als offlinefähige PWA"
```

### Task 9: Full regression and real-browser acceptance

**Files:**
- Create: `tests/slitherlink.browser.js`
- Modify: `Slitherlink.html` only for defects proven by these checks.

**Interfaces:**
- Consumes: all prior tasks and core helpers for constructing saved-game fixtures.
- Produces: repeatable local HTTP/browser acceptance script; no runtime dependency added to the app.

- [ ] **Step 1: Write the browser acceptance script**

Use `require('playwright')`, `process.env.BROWSER_EXECUTABLE` when supplied, and a local Node HTTP server on `127.0.0.1`. Inject Task 4 save fixtures to avoid random generation in UI tests. Cover:

1. 360×800 touch layout without horizontal overflow; 10×10 targets are at least 24 pixels or satisfy spacing.
2. Touch tap, mouse drag and CDP touch drag; correct line/cross states, one undo per drag, and no board-gesture page scroll.
3. Keyboard arrows/Enter/Space/L/X/Delete/Ctrl+Z/H and visible focus.
4. All seven theme selections, dark `colorScheme`, reduced motion, rules dialog focus trap/Escape.
5. Hint, timer, save/reload, new-game confirmation, and a one-move-away fixture reaching the win dialog.
6. Worker generation for each size and stale-request protection when sizes change quickly.
7. Manifest via CDP `Page.getAppManifest` without errors; service-worker readiness; offline reload of Slitherlink.
8. Sudoku registration remains at root with root `/sw.js`; both Sudoku and Slitherlink reload offline in the same context.

- [ ] **Step 2: Run the complete automated suite**

Run: `node --test tests/*.test.js`
Expected: all existing and new tests PASS.

- [ ] **Step 3: Run real-browser acceptance**

Run:

```bash
BROWSER_EXECUTABLE="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
NODE_PATH="$(npm root -g)" node tests/slitherlink.browser.js
```

Expected: every acceptance check PASS. On another machine, use Playwright’s installed Chromium or set `BROWSER_EXECUTABLE`. Write any failure as a regression test before fixing it, then rerun both commands.

- [ ] **Step 4: Inspect final mobile and desktop rendering**

Capture 360×800 and desktop screenshots in light and one dark theme, plus the win dialog. Inspect board clarity, focus, target separation, text wrapping, and theme contrast; record that actual Android hardware installation was not tested unless a device is available.

- [ ] **Step 5: Commit verification assets**

```bash
git add tests/slitherlink.browser.js Slitherlink.html
git commit -m "test: Slitherlink Browser- und Offline-Abnahme"
```

Do not commit screenshots, browser binaries, `node_modules`, or temporary server files.
