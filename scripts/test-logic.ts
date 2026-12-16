import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { generateEndlessLevel } from '../src/game/generator';
import {
  applyMagnet,
  applyTap,
  applyTapAtCell,
  createGameState,
  getExitRoute,
  getUnblockedCrates,
  isCrateUnblocked,
  restoreSnapshot,
  snapshotState,
  validateLevel,
} from '../src/game/logic';
import { findSafeMoveFromState, solveLevel } from '../src/game/solver';
import { LAYOUT_TEMPLATES, parseLayoutTemplate } from '../src/game/templates';
import { LevelData } from '../src/game/types';

function runTest(name: string, fn: () => void): void {
  fn();
  console.log(`PASS: ${name}`);
}

runTest('BFS accessibility handles enclosed rings, winding 90-degree exits, blockers, and chutes', () => {
  // 5x5 grid with a closed ring around (2,2) + interior empty cell at (2,1)
  const level: LevelData = {
    id: 't-bfs',
    name: 'BFS',
    rows: 5,
    cols: 5,
    blockers: [
      { row: 1, col: 0 },
      { row: 2, col: 0 },
      { row: 3, col: 0 },
      { row: 1, col: 3 },
      { row: 2, col: 3 },
      { row: 3, col: 3 },
    ],
    chutes: [{ row: 1, col: 1, dir: 'right', queue: [] }],
    crates: [
      { row: 1, col: 2, fruit: 'strawberry' }, // seals top of interior pocket
      { row: 2, col: 2, fruit: 'banana' }, // trapped inside despite empty neighbor at (2,1)!
      { row: 3, col: 1, fruit: 'strawberry' },
      { row: 3, col: 2, fruit: 'strawberry' }, // seals bottom of interior pocket
      { row: 4, col: 1, fruit: 'banana' }, // blocks (3,1) from below
      { row: 4, col: 2, fruit: 'banana' }, // blocks (3,2) from below
    ],
  };

  const state = createGameState(level);
  // Initially (2,2) is surrounded by chute (1,1), crate (1,2), blockers (2,0)&(2,3), crates (3,1)&(3,2)
  // Even though (2,1) is empty, there is NO path to the border!
  assert.equal(isCrateUnblocked(state, 1), false);
  assert.equal(getExitRoute(state, state.crates.get(1)!), null);

  // Outer accessible crates: (4,1) id=4, (4,2) id=5, and (1,2) id=0 (empty (0,2) above it!)
  assert.deepEqual(
    getUnblockedCrates(state).map((c) => c.id),
    [0, 4, 5]
  );

  // Removing (4,1) exposes (3,1) -> removing (3,1) opens winding path (2,1)->(3,1)->(4,1) for (2,2)!
  assert.equal(applyTap(state, 4).ok, true);
  assert.equal(isCrateUnblocked(state, 2), true); // (3,1)
  assert.equal(isCrateUnblocked(state, 1), false); // (2,2) still blocked

  assert.equal(applyTap(state, 2).ok, true); // removes (3,1)
  assert.equal(isCrateUnblocked(state, 1), true); // now (2,2) has a 90-degree path!
  const route = getExitRoute(state, state.crates.get(1)!);
  assert.ok(route !== null);
  assert.equal(route?.exitDir, 'down');
  assert.deepEqual(route?.path, [
    { row: 2, col: 1 },
    { row: 3, col: 1 },
    { row: 4, col: 1 },
  ]);
});

runTest('Grouped tray insertion & synchronous match-3', () => {
  const level: LevelData = {
    id: 't-tray',
    name: 'Tray',
    rows: 3,
    cols: 3,
    crates: [
      { row: 0, col: 0, fruit: 'strawberry' },
      { row: 0, col: 1, fruit: 'banana' },
      { row: 0, col: 2, fruit: 'strawberry' },
      { row: 1, col: 0, fruit: 'strawberry' },
      { row: 1, col: 1, fruit: 'banana' },
      { row: 1, col: 2, fruit: 'banana' },
    ],
  };
  const state = createGameState(level);
  assert.equal(applyTap(state, 0).ok, true);
  assert.equal(applyTap(state, 1).ok, true);
  assert.deepEqual(
    state.tray.map((x) => x.fruit),
    ['strawberry', 'banana']
  );

  const r3 = applyTap(state, 2);
  assert.equal(r3.ok, true);
  if (r3.ok) {
    assert.equal(r3.insertIndex, 1);
  }
  assert.deepEqual(
    state.tray.map((x) => x.fruit),
    ['strawberry', 'strawberry', 'banana']
  );

  const r4 = applyTap(state, 3);
  assert.equal(r4.ok, true);
  if (r4.ok) {
    assert.ok(r4.pack !== null);
    assert.equal(r4.pack?.fruit, 'strawberry');
    assert.deepEqual(r4.pack?.slotIndices, [0, 1, 2]);
  }
  assert.equal(state.packedBoxes, 1);
  assert.deepEqual(
    state.tray.map((x) => x.fruit),
    ['banana']
  );
});

runTest('7th slot completing match-3 does NOT lose; 7th unmatched loses', () => {
  const makeBase = (): LevelData => ({
    id: 't-7th',
    name: 'Seventh',
    rows: 3,
    cols: 4,
    crates: [
      { row: 0, col: 0, fruit: 'strawberry' },
      { row: 0, col: 1, fruit: 'strawberry' },
      { row: 0, col: 2, fruit: 'banana' },
      { row: 0, col: 3, fruit: 'banana' },
      { row: 1, col: 0, fruit: 'grapes' },
      { row: 1, col: 3, fruit: 'grapes' },
      { row: 2, col: 0, fruit: 'strawberry' },
      { row: 2, col: 1, fruit: 'banana' },
      { row: 2, col: 2, fruit: 'grapes' },
      { row: 2, col: 3, fruit: 'avocado' },
      { row: 1, col: 1, fruit: 'avocado' },
      { row: 1, col: 2, fruit: 'avocado' },
    ],
  });

  const sWin7 = createGameState(makeBase());
  for (let id = 0; id < 6; id++) applyTap(sWin7, id);
  assert.equal(sWin7.tray.length, 6);
  assert.equal(sWin7.status, 'playing');

  const resMatch7 = applyTap(sWin7, 6);
  assert.equal(resMatch7.ok, true);
  assert.equal(sWin7.tray.length, 4);
  assert.equal(sWin7.status, 'playing');

  const sLose7 = createGameState(makeBase());
  for (let id = 0; id < 6; id++) applyTap(sLose7, id);
  const resFail7 = applyTap(sLose7, 9);
  assert.equal(resFail7.ok, true);
  assert.equal(sLose7.tray.length, 7);
  assert.equal(sLose7.status, 'lost');
});

runTest('Double-tapping same crate rejects cleanly without mutating state', () => {
  const level: LevelData = {
    id: 't-double',
    name: 'DoubleTap',
    rows: 2,
    cols: 3,
    crates: [
      { row: 0, col: 0, fruit: 'strawberry' },
      { row: 0, col: 1, fruit: 'strawberry' },
      { row: 0, col: 2, fruit: 'strawberry' },
    ],
  };
  const state = createGameState(level);
  const first = applyTapAtCell(state, 0, 0);
  assert.equal(first.ok, true);
  const second = applyTap(state, 0);
  assert.equal(second.ok, false);
  if (!second.ok) {
    assert.equal(second.reason, 'missing-crate');
  }
  assert.equal(state.taps, 1);
  assert.equal(state.tray.length, 1);
});

runTest('Chute spawns queued crate when spawn cell clears and stays solid when empty', () => {
  const level: LevelData = {
    id: 't-chute',
    name: 'Chute',
    rows: 2,
    cols: 3,
    chutes: [{ row: 0, col: 0, dir: 'right', queue: ['banana', 'banana'] }],
    crates: [
      { row: 0, col: 1, fruit: 'strawberry' },
      { row: 1, col: 0, fruit: 'strawberry' },
      { row: 1, col: 1, fruit: 'strawberry' },
      { row: 1, col: 2, fruit: 'banana' },
    ],
  };
  const state = createGameState(level);
  assert.equal(state.chutes[0].queue.length, 2);

  const r1 = applyTap(state, 0);
  assert.equal(r1.ok, true);
  if (r1.ok) {
    assert.equal(r1.spawned.length, 1);
    assert.equal(r1.spawned[0].crate.fruit, 'banana');
  }
  assert.equal(state.chutes[0].queue.length, 1);

  const spawnedId1 = r1.ok ? r1.spawned[0].crate.id : -1;
  const r2 = applyTap(state, spawnedId1);
  assert.equal(r2.ok, true);
  if (r2.ok) {
    assert.equal(r2.spawned.length, 1);
  }
  assert.equal(state.chutes[0].queue.length, 0);

  const spawnedId2 = r2.ok ? r2.spawned[0].crate.id : -1;
  const r3 = applyTap(state, spawnedId2);
  assert.equal(r3.ok, true);
  if (r3.ok) {
    assert.equal(r3.spawned.length, 0);
  }
  assert.deepEqual(state.grid[0][0], { kind: 'chute', index: 0 });
});

runTest('validateLevel catches invalid counts, duplicate coords, out-of-bounds, and bad chute spawns', () => {
  const badCount = validateLevel({
    id: 'b1',
    name: 'Bad',
    rows: 2,
    cols: 2,
    crates: [
      { row: 0, col: 0, fruit: 'strawberry' },
      { row: 0, col: 1, fruit: 'strawberry' },
    ],
  });
  assert.equal(badCount.valid, false);

  const dupCoord = validateLevel({
    id: 'b2',
    name: 'Dup',
    rows: 2,
    cols: 3,
    crates: [
      { row: 0, col: 0, fruit: 'strawberry' },
      { row: 0, col: 0, fruit: 'strawberry' },
      { row: 0, col: 1, fruit: 'strawberry' },
    ],
  });
  assert.equal(dupCoord.valid, false);

  const outOfBounds = validateLevel({
    id: 'b3',
    name: 'OOB',
    rows: 2,
    cols: 2,
    crates: [
      { row: 0, col: 0, fruit: 'strawberry' },
      { row: 0, col: 1, fruit: 'strawberry' },
      { row: 2, col: 0, fruit: 'strawberry' },
    ],
  });
  assert.equal(outOfBounds.valid, false);

  const badChuteSpawn = validateLevel({
    id: 'b4',
    name: 'BadChute',
    rows: 2,
    cols: 2,
    chutes: [{ row: 0, col: 0, dir: 'up', queue: ['strawberry'] }],
    crates: [
      { row: 1, col: 0, fruit: 'strawberry' },
      { row: 1, col: 1, fruit: 'strawberry' },
    ],
  });
  assert.equal(badChuteSpawn.valid, false);
});

runTest('Solver detects enclosed deadlock and replays all 5 shipped levels to win', () => {
  const deadlockLevel: LevelData = {
    id: 't-deadlock',
    name: 'Deadlock',
    rows: 3,
    cols: 3,
    blockers: [
      { row: 0, col: 1 },
      { row: 1, col: 0 },
      { row: 1, col: 2 },
      { row: 2, col: 1 },
    ],
    crates: [
      { row: 1, col: 1, fruit: 'strawberry' }, // enclosed by 4 blockers
      { row: 0, col: 0, fruit: 'strawberry' },
      { row: 2, col: 2, fruit: 'strawberry' },
    ],
  };
  const deadReport = solveLevel(deadlockLevel, { rollouts: 100 });
  assert.equal(deadReport.valid, true);
  assert.equal(deadReport.solvable, false);

  const levelsDir = resolve(process.cwd(), 'public', 'levels');
  const filenames = JSON.parse(readFileSync(join(levelsDir, 'index.json'), 'utf8')) as string[];
  assert.ok(filenames.length >= 5);

  for (const file of filenames) {
    const lvl = JSON.parse(readFileSync(join(levelsDir, file), 'utf8')) as LevelData;
    const report = solveLevel(lvl, { rollouts: 200 });
    assert.equal(report.valid, true, `${file} should be valid`);
    assert.equal(report.solvable, true, `${file} should be solvable`);
    assert.equal(report.sampleSolution.length, report.totalCrates, `${file} solution length mismatch`);

    const state = createGameState(lvl);
    for (const id of report.sampleSolution) {
      const res = applyTap(state, id);
      assert.equal(res.ok, true, `${file} replay failed at crate ${id}`);
    }
    assert.equal(state.status, 'won', `${file} replay did not end in won`);
  }
});

runTest('findSafeMoveFromState handles empty first chute with non-empty second chute', () => {
  const twoChuteLevel: LevelData = {
    id: 't-two-chutes',
    name: 'Two Chutes',
    rows: 3,
    cols: 3,
    chutes: [
      { row: 0, col: 0, dir: 'right', queue: [] },
      { row: 2, col: 0, dir: 'right', queue: ['strawberry', 'strawberry'] },
    ],
    crates: [
      { row: 0, col: 1, fruit: 'banana' },
      { row: 0, col: 2, fruit: 'banana' },
      { row: 1, col: 2, fruit: 'banana' },
      { row: 2, col: 1, fruit: 'strawberry' },
    ],
  };

  const report = solveLevel(twoChuteLevel, { rollouts: 50 });
  assert.equal(report.valid, true);
  assert.equal(report.solvable, true);

  const state = createGameState(twoChuteLevel);
  const safeId = findSafeMoveFromState(state);
  assert.notEqual(safeId, null);
  assert.ok(state.crates.has(safeId!));
});

runTest('Endless layout templates pass integrity, cap, and full BFS reachability checks', () => {
  for (const tpl of LAYOUT_TEMPLATES) {
    const parsed = parseLayoutTemplate(tpl);
    assert.ok(parsed.rows <= 6 && parsed.cols <= 7, `${tpl.id} exceeds 6x7 cap`);
    const queueTotal = parsed.chutes.reduce((sum, ch) => sum + ch.queueLen, 0);
    const totalCrates = parsed.crateSlots.length + queueTotal;
    assert.ok(totalCrates <= 30, `${tpl.id} exceeds 30 crates`);
    assert.equal(totalCrates % 3, 0, `${tpl.id} total crates not divisible by 3`);

    const slotSet = new Set(parsed.crateSlots.map((p) => `${p.row},${p.col}`));
    const spawnSeen = new Set<string>();
    for (const ch of parsed.chutes) {
      assert.ok(
        ch.spawnRow >= 0 && ch.spawnRow < parsed.rows && ch.spawnCol >= 0 && ch.spawnCol < parsed.cols,
        `${tpl.id} chute spawn OOB`
      );
      const key = `${ch.spawnRow},${ch.spawnCol}`;
      assert.ok(slotSet.has(key), `${tpl.id} chute spawn (${key}) must be a crate slot`);
      assert.ok(!spawnSeen.has(key), `${tpl.id} duplicate chute spawn (${key})`);
      spawnSeen.add(key);
    }

    // Verify perimeter BFS (treating only blockers/chutes as walls) reaches every crate slot
    const blocked = new Set<string>([
      ...parsed.blockers.map((b) => `${b.row},${b.col}`),
      ...parsed.chutes.map((c) => `${c.row},${c.col}`),
    ]);
    const visited = new Set<string>();
    const queue: [number, number][] = [];
    for (let r = 0; r < parsed.rows; r++) {
      for (let c = 0; c < parsed.cols; c++) {
        if (r !== 0 && r !== parsed.rows - 1 && c !== 0 && c !== parsed.cols - 1) continue;
        const k = `${r},${c}`;
        if (blocked.has(k) || visited.has(k)) continue;
        visited.add(k);
        queue.push([r, c]);
      }
    }
    let head = 0;
    while (head < queue.length) {
      const [r, c] = queue[head++];
      for (const [dr, dc] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= parsed.rows || nc < 0 || nc >= parsed.cols) continue;
        const nk = `${nr},${nc}`;
        if (blocked.has(nk) || visited.has(nk)) continue;
        visited.add(nk);
        queue.push([nr, nc]);
      }
    }
    for (const s of parsed.crateSlots) {
      assert.ok(visited.has(`${s.row},${s.col}`), `${tpl.id} slot (${s.row},${s.col}) unreachable from border`);
    }
  }
});

runTest('Endless generator produces 50 valid, deterministic, replayable levels (stages 6..55)', () => {
  const detA = generateEndlessLevel(12, 3);
  const detB = generateEndlessLevel(12, 3);
  assert.equal(detA.seed, detB.seed);
  assert.deepEqual(detA.level, detB.level);

  const t0 = performance.now();
  for (let stage = 6; stage <= 55; stage++) {
    const res = generateEndlessLevel(stage, 0);
    const val = validateLevel(res.level);
    assert.equal(val.valid, true, `Stage ${stage} invalid: ${val.errors.join(' ')}`);
    assert.ok(res.level.rows <= 6 && res.level.cols <= 7, `Stage ${stage} exceeded 6x7`);
    assert.equal(res.guaranteedSolution.length, val.totalCrates, `Stage ${stage} solution length mismatch`);

    if (stage === 6) assert.equal(res.fruitCount, 5);
    if (stage >= 7 && stage <= 9) assert.equal(res.fruitCount, 6);
    if (stage >= 10 && stage <= 14) assert.equal(res.fruitCount, 7);
    if (stage >= 15) assert.equal(res.fruitCount, 8);

    const hiddenCount = res.level.crates.filter((c) => c.hidden).length;
    if (stage <= 7) {
      assert.equal(hiddenCount, 0, `Stage ${stage} should have 0 hidden crates`);
    } else if (stage <= 10) {
      assert.equal(hiddenCount, 2, `Stage ${stage} should have 2 hidden crates`);
    } else if (stage <= 12) {
      assert.equal(hiddenCount, 3, `Stage ${stage} should have 3 hidden crates`);
    } else if (stage === 13) {
      assert.equal(hiddenCount, 4, `Stage ${stage} should have 4 hidden crates`);
    } else if (stage <= 16) {
      assert.equal(hiddenCount, 5, `Stage ${stage} should have 5 hidden crates`);
    } else {
      assert.equal(hiddenCount, 6, `Stage ${stage} should have 6 hidden crates`);
    }

    const qLens = (res.level.chutes ?? []).map((c) => c.queue.length);
    const minQ = Math.min(...qLens);
    const maxQ = Math.max(...qLens);
    if (stage <= 13) {
      assert.equal(minQ, 3, `Stage ${stage} chute min length expected 3`);
      assert.equal(maxQ, 3, `Stage ${stage} chute max length expected 3`);
      assert.ok(val.totalCrates <= 30, `Stage ${stage} exceeded 30 crates`);
    } else if (stage <= 16) {
      assert.ok(minQ >= 4 && maxQ <= 5, `Stage ${stage} chute lengths ${qLens.join(',')} expected 4-5`);
      assert.ok(val.totalCrates <= 33, `Stage ${stage} exceeded 33 crates`);
    } else {
      assert.ok(minQ >= 5 && maxQ <= 6, `Stage ${stage} chute lengths ${qLens.join(',')} expected 5-6`);
      assert.ok(val.totalCrates <= 36, `Stage ${stage} exceeded 36 crates`);
    }

    const state = createGameState(res.level);
    for (const id of res.guaranteedSolution) {
      const mv = applyTap(state, id);
      assert.equal(mv.ok, true, `Stage ${stage} replay failed at crate ${id}`);
    }
    assert.equal(state.status, 'won', `Stage ${stage} replay did not end in won`);
  }
  const elapsedMs = Math.round(performance.now() - t0);
  console.log(`  Generated & replayed 50 Endless levels in ${elapsedMs}ms (${(elapsedMs / 50).toFixed(1)}ms/level)`);
  assert.ok(elapsedMs < 3000, `50-level generation took ${elapsedMs}ms (>= 3000ms)`);
});

runTest('Mystery (?) crates block tapping until orthogonal neighbor leaves (no chain reveal) & solver handles them', () => {
  const mysteryLevel: LevelData = {
    id: 't-mystery',
    name: 'Mystery',
    rows: 2,
    cols: 3,
    crates: [
      { row: 0, col: 0, fruit: 'strawberry' },
      { row: 0, col: 1, fruit: 'strawberry', hidden: true },
      { row: 0, col: 2, fruit: 'strawberry', hidden: true },
    ],
  };

  const state = createGameState(mysteryLevel);
  assert.equal(isCrateUnblocked(state, 1), false);
  assert.equal(isCrateUnblocked(state, 2), false);
  assert.deepEqual(
    getUnblockedCrates(state).map((c) => c.id),
    [0]
  );

  const blockedAttempt = applyTap(state, 1);
  assert.equal(blockedAttempt.ok, false);

  // Removing crate 0 reveals crate 1 only (no chain reveal to crate 2)
  const r1 = applyTap(state, 0);
  assert.equal(r1.ok, true);
  if (r1.ok) {
    assert.deepEqual(r1.revealedIds, [1]);
  }
  assert.equal(state.crates.get(1)?.hidden, false);
  assert.equal(state.crates.get(2)?.hidden, true);
  assert.equal(isCrateUnblocked(state, 1), true);
  assert.equal(isCrateUnblocked(state, 2), false);

  const r2 = applyTap(state, 1);
  assert.equal(r2.ok, true);
  if (r2.ok) {
    assert.deepEqual(r2.revealedIds, [2]);
  }
  assert.equal(applyTap(state, 2).ok, true);
  assert.equal(state.status, 'won');

  // Solver detects unrevealable mystery crate isolated by blockers
  const deadMystery: LevelData = {
    id: 't-mystery-dead',
    name: 'DeadMystery',
    rows: 3,
    cols: 3,
    blockers: [
      { row: 0, col: 1 },
      { row: 1, col: 0 },
      { row: 1, col: 2 },
      { row: 2, col: 1 },
    ],
    crates: [
      { row: 1, col: 1, fruit: 'strawberry', hidden: true },
      { row: 0, col: 0, fruit: 'strawberry' },
      { row: 2, col: 2, fruit: 'strawberry' },
    ],
  };
  assert.equal(solveLevel(deadMystery, { rollouts: 50 }).solvable, false);
  assert.equal(solveLevel(mysteryLevel, { rollouts: 50 }).solvable, true);
});

runTest('Undo snapshot restores tapped crate, tray, chute queue, and re-hides revealed (?) crate', () => {
  const level: LevelData = {
    id: 't-undo',
    name: 'Undo',
    rows: 2,
    cols: 3,
    chutes: [{ row: 0, col: 0, dir: 'right', queue: ['banana'] }],
    crates: [
      { row: 0, col: 1, fruit: 'strawberry' },
      { row: 0, col: 2, fruit: 'banana', hidden: true },
      { row: 1, col: 0, fruit: 'strawberry' },
      { row: 1, col: 1, fruit: 'strawberry' },
      { row: 1, col: 2, fruit: 'banana' },
    ],
  };

  let state = createGameState(level);
  const snap = snapshotState(state);
  const r1 = applyTap(state, 0);
  assert.equal(r1.ok, true);
  assert.equal(state.tray.length, 1);
  assert.equal(state.crates.get(1)?.hidden, false);
  assert.equal(state.chutes[0].queue.length, 0);

  state = restoreSnapshot(level, snap);
  assert.equal(state.tray.length, 0);
  assert.equal(state.crates.get(0)?.row, 0);
  assert.equal(state.crates.get(1)?.hidden, true);
  assert.equal(state.chutes[0].queue.length, 1);
});

runTest('Magnet packs matching fruit from tray + trapped board + chute and reveals adjacent (?) crate', () => {
  const level: LevelData = {
    id: 't-magnet',
    name: 'Magnet',
    rows: 3,
    cols: 4,
    blockers: [
      { row: 0, col: 1 },
      { row: 1, col: 0 },
      { row: 2, col: 1 },
    ],
    chutes: [{ row: 0, col: 3, dir: 'down', queue: ['strawberry'] }],
    crates: [
      { row: 0, col: 0, fruit: 'strawberry' },
      { row: 1, col: 1, fruit: 'strawberry' }, // completely trapped by blockers & (1,2)
      { row: 1, col: 2, fruit: 'banana', hidden: true }, // adjacent to (1,1), reveals on Magnet pull!
      { row: 1, col: 3, fruit: 'banana' },
      { row: 2, col: 3, fruit: 'banana' },
    ],
  };

  const state = createGameState(level);
  assert.equal(applyTap(state, 0).ok, true);
  const mag = applyMagnet(state);
  assert.equal(mag.ok, true);
  if (mag.ok) {
    assert.equal(mag.fruit, 'strawberry');
    assert.deepEqual(mag.trayCrateIds, [0]);
    assert.equal(mag.pulled.length, 2);
    assert.equal(mag.pulled[0].id, 1);
    assert.equal(mag.pulled[0].source, 'board');
    assert.equal(mag.pulled[1].source, 'chute');
    assert.deepEqual(mag.revealedIds, [2]);
  }
  assert.equal(state.packedBoxes, 1);
  assert.equal(state.tray.length, 0);
  assert.equal(state.crates.get(2)?.hidden, false);

  assert.equal(applyTap(state, 3).ok, true);
  assert.equal(applyTap(state, 4).ok, true);
  assert.equal(applyTap(state, 2).ok, true);
  assert.equal(state.status, 'won');
});

console.log('\nAll logic and solver tests passed.');
