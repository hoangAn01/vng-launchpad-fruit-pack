import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  applyTap,
  applyTapAtCell,
  createGameState,
  getBlockingCell,
  getUnblockedCrates,
  validateLevel,
} from '../src/game/logic';
import { findSafeMoveFromState, solveLevel } from '../src/game/solver';
import { LevelData } from '../src/game/types';

function runTest(name: string, fn: () => void): void {
  fn();
  console.log(`PASS: ${name}`);
}

runTest('Raycast checks all 4 directions, blockers, and chutes', () => {
  const level: LevelData = {
    id: 't-raycast',
    name: 'Raycast',
    rows: 4,
    cols: 4,
    crates: [
      { row: 0, col: 1, fruit: 'strawberry', dir: 'up' },
      { row: 1, col: 1, fruit: 'strawberry', dir: 'up' }, // blocked by (0,1)
      { row: 2, col: 0, fruit: 'strawberry', dir: 'left' },
      { row: 2, col: 2, fruit: 'banana', dir: 'down' }, // blocked by blocker at (3,2)
      { row: 0, col: 3, fruit: 'banana', dir: 'right' },
      { row: 1, col: 3, fruit: 'banana', dir: 'down' }, // blocked by chute at (2,3)
    ],
    blockers: [{ row: 3, col: 2 }],
    chutes: [{ row: 2, col: 3, dir: 'left', queue: ['grapes', 'grapes', 'grapes'] }],
  };
  const state = createGameState(level);
  assert.deepEqual(getBlockingCell(state, state.crates.get(1)!), { row: 0, col: 1 });
  assert.deepEqual(getBlockingCell(state, state.crates.get(3)!), { row: 3, col: 2 });
  assert.deepEqual(getBlockingCell(state, state.crates.get(5)!), { row: 2, col: 3 });

  const unblockedIds = getUnblockedCrates(state).map((c) => c.id);
  // crates 0, 2, 4 are unblocked; chute crate at (2,2)? Wait: (2,2) has crate 3 (banana, down), so chute spawn is occupied!
  assert.deepEqual(unblockedIds, [0, 2, 4]);
});

runTest('Grouped tray insertion & synchronous match-3', () => {
  const level: LevelData = {
    id: 't-tray',
    name: 'Tray',
    rows: 3,
    cols: 3,
    crates: [
      { row: 0, col: 0, fruit: 'strawberry', dir: 'up' },
      { row: 0, col: 1, fruit: 'banana', dir: 'up' },
      { row: 0, col: 2, fruit: 'strawberry', dir: 'up' },
      { row: 1, col: 0, fruit: 'strawberry', dir: 'left' },
      { row: 1, col: 1, fruit: 'banana', dir: 'down' },
      { row: 1, col: 2, fruit: 'banana', dir: 'right' },
    ],
  };
  const state = createGameState(level);
  const r1 = applyTap(state, 0); // strawberry
  assert.equal(r1.ok, true);
  const r2 = applyTap(state, 1); // banana
  assert.equal(r2.ok, true);
  assert.deepEqual(
    state.tray.map((x) => x.fruit),
    ['strawberry', 'banana']
  );

  // Tapping 2nd strawberry inserts right after 1st strawberry (index 1), before banana!
  const r3 = applyTap(state, 2);
  assert.equal(r3.ok, true);
  if (r3.ok) {
    assert.equal(r3.insertIndex, 1);
  }
  assert.deepEqual(
    state.tray.map((x) => x.fruit),
    ['strawberry', 'strawberry', 'banana']
  );

  // Tapping 3rd strawberry triggers synchronous pack!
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
      { row: 0, col: 0, fruit: 'strawberry', dir: 'up' },
      { row: 0, col: 1, fruit: 'strawberry', dir: 'up' },
      { row: 0, col: 2, fruit: 'banana', dir: 'up' },
      { row: 0, col: 3, fruit: 'banana', dir: 'up' },
      { row: 1, col: 0, fruit: 'grapes', dir: 'left' },
      { row: 1, col: 3, fruit: 'grapes', dir: 'right' },
      { row: 2, col: 0, fruit: 'strawberry', dir: 'down' },
      { row: 2, col: 1, fruit: 'banana', dir: 'down' },
      { row: 2, col: 2, fruit: 'grapes', dir: 'down' },
      { row: 2, col: 3, fruit: 'avocado', dir: 'down' },
      { row: 1, col: 1, fruit: 'avocado', dir: 'up' },
      { row: 1, col: 2, fruit: 'avocado', dir: 'up' },
    ],
  });

  // Case A: 2S + 2B + 2G = 6 slots, then 7th is S -> matches 3, tray drops to 4, status stays playing
  const sWin7 = createGameState(makeBase());
  for (let id = 0; id < 6; id++) applyTap(sWin7, id);
  assert.equal(sWin7.tray.length, 6);
  assert.equal(sWin7.status, 'playing');

  const resMatch7 = applyTap(sWin7, 6); // 3rd strawberry
  assert.equal(resMatch7.ok, true);
  assert.equal(sWin7.tray.length, 4);
  assert.equal(sWin7.status, 'playing');

  // Case B: 2S + 2B + 2G = 6 slots, then 7th is avocado -> tray length 7, status === 'lost'
  const sLose7 = createGameState(makeBase());
  for (let id = 0; id < 6; id++) applyTap(sLose7, id);
  const resFail7 = applyTap(sLose7, 9); // avocado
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
      { row: 0, col: 0, fruit: 'strawberry', dir: 'up' },
      { row: 0, col: 1, fruit: 'strawberry', dir: 'up' },
      { row: 0, col: 2, fruit: 'strawberry', dir: 'up' },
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
      { row: 0, col: 1, fruit: 'strawberry', dir: 'up' },
      { row: 1, col: 0, fruit: 'strawberry', dir: 'down' },
      { row: 1, col: 1, fruit: 'strawberry', dir: 'down' },
      { row: 1, col: 2, fruit: 'banana', dir: 'right' },
    ],
  };
  const state = createGameState(level);
  assert.equal(state.chutes[0].queue.length, 2);

  // Tap (0,1) -> clears spawn cell -> spawns first banana
  const r1 = applyTap(state, 0);
  assert.equal(r1.ok, true);
  if (r1.ok) {
    assert.equal(r1.spawned.length, 1);
    assert.equal(r1.spawned[0].crate.fruit, 'banana');
  }
  assert.equal(state.chutes[0].queue.length, 1);

  // Tap spawned banana -> spawns 2nd banana
  const spawnedId1 = r1.ok ? r1.spawned[0].crate.id : -1;
  const r2 = applyTap(state, spawnedId1);
  assert.equal(r2.ok, true);
  if (r2.ok) {
    assert.equal(r2.spawned.length, 1);
  }
  assert.equal(state.chutes[0].queue.length, 0);

  // Tap 2nd banana -> queue empty, nothing spawns, chute cell remains solid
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
      { row: 0, col: 0, fruit: 'strawberry', dir: 'up' },
      { row: 0, col: 1, fruit: 'strawberry', dir: 'up' },
    ],
  });
  assert.equal(badCount.valid, false);

  const dupCoord = validateLevel({
    id: 'b2',
    name: 'Dup',
    rows: 2,
    cols: 3,
    crates: [
      { row: 0, col: 0, fruit: 'strawberry', dir: 'up' },
      { row: 0, col: 0, fruit: 'strawberry', dir: 'up' },
      { row: 0, col: 1, fruit: 'strawberry', dir: 'up' },
    ],
  });
  assert.equal(dupCoord.valid, false);

  const outOfBounds = validateLevel({
    id: 'b3',
    name: 'OOB',
    rows: 2,
    cols: 2,
    crates: [
      { row: 0, col: 0, fruit: 'strawberry', dir: 'up' },
      { row: 0, col: 1, fruit: 'strawberry', dir: 'up' },
      { row: 2, col: 0, fruit: 'strawberry', dir: 'up' },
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
      { row: 1, col: 0, fruit: 'strawberry', dir: 'down' },
      { row: 1, col: 1, fruit: 'strawberry', dir: 'down' },
    ],
  });
  assert.equal(badChuteSpawn.valid, false);
});

runTest('Solver detects head-on deadlock and replays all 5 shipped levels to win', () => {
  const deadlockLevel: LevelData = {
    id: 't-deadlock',
    name: 'Deadlock',
    rows: 2,
    cols: 3,
    crates: [
      { row: 0, col: 0, fruit: 'strawberry', dir: 'right' },
      { row: 0, col: 1, fruit: 'strawberry', dir: 'left' },
      { row: 1, col: 0, fruit: 'strawberry', dir: 'down' },
    ],
  };
  const deadReport = solveLevel(deadlockLevel, { rollouts: 100 });
  assert.equal(deadReport.valid, true);
  assert.equal(deadReport.solvable, false);

  const levelsDir = resolve(process.cwd(), 'public', 'levels');
  const filenames = JSON.parse(readFileSync(join(levelsDir, 'index.json'), 'utf8')) as string[];
  assert.equal(filenames.length, 5);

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
      { row: 0, col: 1, fruit: 'banana', dir: 'up' },
      { row: 0, col: 2, fruit: 'banana', dir: 'up' },
      { row: 1, col: 2, fruit: 'banana', dir: 'right' },
      { row: 2, col: 1, fruit: 'strawberry', dir: 'right' },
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

console.log('\nAll logic and solver tests passed.');
