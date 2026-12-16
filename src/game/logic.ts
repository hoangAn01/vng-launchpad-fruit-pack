import {
  CellOccupant,
  DIR_DELTA,
  DIRECTIONS,
  Direction,
  FRUIT_TYPES,
  FruitType,
  GameState,
  GridPos,
  LevelData,
  MoveResult,
  PackEvent,
  RuntimeChute,
  RuntimeCrate,
  SpawnEvent,
  ValidationResult,
} from './types';

const FRUIT_SET = new Set<string>(FRUIT_TYPES);
const DIR_SET = new Set<string>(DIRECTIONS);

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function posKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function validateLevel(raw: unknown): ValidationResult {
  const errors: string[] = [];
  const fruitCounts: Partial<Record<FruitType, number>> = {};

  if (!raw || typeof raw !== 'object') {
    return {
      valid: false,
      errors: ['Level data must be a JSON object.'],
      totalCrates: 0,
      totalBoxes: 0,
      fruitCounts,
    };
  }

  const level = raw as Partial<LevelData>;
  if (typeof level.id !== 'string' || !level.id.trim()) {
    errors.push('Missing or empty level "id".');
  }
  if (typeof level.name !== 'string' || !level.name.trim()) {
    errors.push('Missing or empty level "name".');
  }
  if (!isIntInRange(level.rows, 2, 10)) {
    errors.push('"rows" must be an integer between 2 and 10.');
  }
  if (!isIntInRange(level.cols, 2, 10)) {
    errors.push('"cols" must be an integer between 2 and 10.');
  }

  const traySize = level.traySize ?? 7;
  if (!isIntInRange(traySize, 3, 10)) {
    errors.push('"traySize" must be an integer between 3 and 10.');
  }

  if (!Array.isArray(level.crates) || level.crates.length === 0) {
    errors.push('"crates" must be a non-empty array.');
  }

  const rows = typeof level.rows === 'number' ? level.rows : 0;
  const cols = typeof level.cols === 'number' ? level.cols : 0;
  const occupied = new Map<string, string>();
  const nonSpawnable = new Set<string>();

  const blockers = Array.isArray(level.blockers) ? level.blockers : [];
  if (level.blockers !== undefined && !Array.isArray(level.blockers)) {
    errors.push('"blockers" must be an array when provided.');
  }

  blockers.forEach((b, idx) => {
    if (!b || !isIntInRange(b.row, 0, rows - 1) || !isIntInRange(b.col, 0, cols - 1)) {
      errors.push(`Blocker #${idx} has out-of-bounds coordinates.`);
      return;
    }
    const key = posKey(b.row, b.col);
    if (occupied.has(key)) {
      errors.push(`Cell (${b.row}, ${b.col}) is occupied twice (blocker #${idx} vs ${occupied.get(key)}).`);
    } else {
      occupied.set(key, `blocker #${idx}`);
      nonSpawnable.add(key);
    }
  });

  const chutes = Array.isArray(level.chutes) ? level.chutes : [];
  if (level.chutes !== undefined && !Array.isArray(level.chutes)) {
    errors.push('"chutes" must be an array when provided.');
  }

  chutes.forEach((c, idx) => {
    if (!c || !isIntInRange(c.row, 0, rows - 1) || !isIntInRange(c.col, 0, cols - 1)) {
      errors.push(`Chute #${idx} has out-of-bounds coordinates.`);
      return;
    }
    if (!DIR_SET.has(String(c.dir))) {
      errors.push(`Chute #${idx} has invalid direction "${String(c.dir)}".`);
      return;
    }
    const key = posKey(c.row, c.col);
    if (occupied.has(key)) {
      errors.push(`Cell (${c.row}, ${c.col}) is occupied twice (chute #${idx} vs ${occupied.get(key)}).`);
    } else {
      occupied.set(key, `chute #${idx}`);
      nonSpawnable.add(key);
    }

    if (!Array.isArray(c.queue)) {
      errors.push(`Chute #${idx} must have a "queue" array.`);
    } else {
      c.queue.forEach((fruit, qIdx) => {
        if (!FRUIT_SET.has(String(fruit))) {
          errors.push(`Chute #${idx} queue[${qIdx}] has invalid fruit "${String(fruit)}".`);
        } else {
          const f = fruit as FruitType;
          fruitCounts[f] = (fruitCounts[f] ?? 0) + 1;
        }
      });
    }
  });

  // Check chute spawn cells after all blockers & chutes are registered
  const spawnTargets = new Set<string>();
  chutes.forEach((c, idx) => {
    if (!c || !isIntInRange(c.row, 0, rows - 1) || !isIntInRange(c.col, 0, cols - 1)) return;
    if (!DIR_SET.has(String(c.dir))) return;
    const [dr, dc] = DIR_DELTA[c.dir as Direction];
    const sr = c.row + dr;
    const sc = c.col + dc;
    if (!isIntInRange(sr, 0, rows - 1) || !isIntInRange(sc, 0, cols - 1)) {
      errors.push(`Chute #${idx} spawn cell (${sr}, ${sc}) is out of bounds.`);
      return;
    }
    const spawnKey = posKey(sr, sc);
    if (nonSpawnable.has(spawnKey)) {
      errors.push(`Chute #${idx} spawn cell (${sr}, ${sc}) is blocked by a blocker or another chute.`);
    }
    if (spawnTargets.has(spawnKey)) {
      errors.push(`Chutes share the same spawn cell (${sr}, ${sc}).`);
    }
    spawnTargets.add(spawnKey);
  });

  const crates = Array.isArray(level.crates) ? level.crates : [];
  crates.forEach((cr, idx) => {
    if (!cr || !isIntInRange(cr.row, 0, rows - 1) || !isIntInRange(cr.col, 0, cols - 1)) {
      errors.push(`Crate #${idx} has out-of-bounds coordinates.`);
      return;
    }
    if (!FRUIT_SET.has(String(cr.fruit))) {
      errors.push(`Crate #${idx} has invalid fruit "${String(cr.fruit)}".`);
    } else {
      const f = cr.fruit as FruitType;
      fruitCounts[f] = (fruitCounts[f] ?? 0) + 1;
    }
    if (!DIR_SET.has(String(cr.dir))) {
      errors.push(`Crate #${idx} has invalid direction "${String(cr.dir)}".`);
    }
    const key = posKey(cr.row, cr.col);
    if (occupied.has(key)) {
      errors.push(`Cell (${cr.row}, ${cr.col}) is occupied twice (crate #${idx} vs ${occupied.get(key)}).`);
    } else {
      occupied.set(key, `crate #${idx}`);
    }
  });

  let totalCrates = 0;
  for (const fruit of FRUIT_TYPES) {
    const count = fruitCounts[fruit] ?? 0;
    if (count > 0) {
      totalCrates += count;
      if (count % 3 !== 0) {
        errors.push(`Fruit "${fruit}" count is ${count}, which is not divisible by 3.`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    totalCrates,
    totalBoxes: Math.floor(totalCrates / 3),
    fruitCounts,
  };
}

export function flushChutes(state: GameState): SpawnEvent[] {
  const spawned: SpawnEvent[] = [];
  for (const chute of state.chutes) {
    if (chute.queue.length === 0) continue;
    const { spawnRow, spawnCol } = chute;
    if (state.grid[spawnRow][spawnCol] !== null) continue;

    const nextCrate = chute.queue.shift()!;
    nextCrate.row = spawnRow;
    nextCrate.col = spawnCol;
    state.crates.set(nextCrate.id, nextCrate);
    state.grid[spawnRow][spawnCol] = { kind: 'crate', id: nextCrate.id };

    spawned.push({
      chuteIndex: chute.index,
      from: { row: chute.row, col: chute.col },
      crate: { ...nextCrate },
      remainingInChute: chute.queue.length,
    });
  }
  return spawned;
}

export function createGameState(level: LevelData): GameState {
  const validation = validateLevel(level);
  if (!validation.valid) {
    throw new Error(`Invalid level "${level?.id ?? 'unknown'}": ${validation.errors.join(' ')}`);
  }

  const rows = level.rows;
  const cols = level.cols;
  const traySize = level.traySize ?? 7;

  const grid: (CellOccupant | null)[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => null)
  );
  const crates = new Map<number, RuntimeCrate>();

  for (const b of level.blockers ?? []) {
    grid[b.row][b.col] = { kind: 'blocker' };
  }

  let nextId = 0;
  for (const spec of level.crates) {
    const crate: RuntimeCrate = {
      id: nextId++,
      row: spec.row,
      col: spec.col,
      fruit: spec.fruit,
      dir: spec.dir,
      source: 'board',
    };
    crates.set(crate.id, crate);
    grid[crate.row][crate.col] = { kind: 'crate', id: crate.id };
  }

  const chutes: RuntimeChute[] = (level.chutes ?? []).map((spec, index) => {
    const [dr, dc] = DIR_DELTA[spec.dir];
    const spawnRow = spec.row + dr;
    const spawnCol = spec.col + dc;
    grid[spec.row][spec.col] = { kind: 'chute', index };

    const queue: RuntimeCrate[] = spec.queue.map((fruit) => ({
      id: nextId++,
      row: spawnRow,
      col: spawnCol,
      fruit,
      dir: spec.dir,
      source: 'chute',
      chuteIndex: index,
    }));

    return {
      index,
      row: spec.row,
      col: spec.col,
      dir: spec.dir,
      spawnRow,
      spawnCol,
      queue,
    };
  });

  const state: GameState = {
    level,
    rows,
    cols,
    traySize,
    crates,
    grid,
    chutes,
    tray: [],
    removedMask: 0n,
    totalCrates: nextId,
    packedBoxes: 0,
    taps: 0,
    peakTrayAfter: 0,
    status: 'playing',
  };

  flushChutes(state);
  if (getRemainingTotal(state) === 0) {
    state.status = 'won';
  } else if (getUnblockedCrates(state).length === 0) {
    state.status = 'deadlock';
  }

  return state;
}

export function getRemainingTotal(state: GameState): number {
  let inChutes = 0;
  for (const chute of state.chutes) {
    inChutes += chute.queue.length;
  }
  return state.crates.size + inChutes;
}

export function getBlockingCell(state: GameState, crate: RuntimeCrate): GridPos | null {
  const [dr, dc] = DIR_DELTA[crate.dir];
  let r = crate.row + dr;
  let c = crate.col + dc;
  while (r >= 0 && r < state.rows && c >= 0 && c < state.cols) {
    if (state.grid[r][c] !== null) {
      return { row: r, col: c };
    }
    r += dr;
    c += dc;
  }
  return null;
}

export function isCrateUnblocked(state: GameState, crateId: number): boolean {
  const crate = state.crates.get(crateId);
  if (!crate) return false;
  return getBlockingCell(state, crate) === null;
}

export function getExitPathCells(state: GameState, crate: RuntimeCrate): GridPos[] {
  const [dr, dc] = DIR_DELTA[crate.dir];
  const cells: GridPos[] = [];
  let r = crate.row + dr;
  let c = crate.col + dc;
  while (r >= 0 && r < state.rows && c >= 0 && c < state.cols) {
    if (state.grid[r][c] !== null) break;
    cells.push({ row: r, col: c });
    r += dr;
    c += dc;
  }
  return cells;
}

export function getUnblockedCrates(state: GameState): RuntimeCrate[] {
  const result: RuntimeCrate[] = [];
  for (const crate of state.crates.values()) {
    if (getBlockingCell(state, crate) === null) {
      result.push(crate);
    }
  }
  result.sort((a, b) => a.id - b.id);
  return result;
}

export function applyTap(state: GameState, crateId: number): MoveResult {
  if (state.status !== 'playing') {
    return { ok: false, reason: 'not-playing' };
  }

  const crate = state.crates.get(crateId);
  if (!crate) {
    return { ok: false, reason: 'missing-crate' };
  }

  const blockerPos = getBlockingCell(state, crate);
  if (blockerPos !== null) {
    return { ok: false, reason: 'blocked', blockerPos };
  }

  const crateCopy: RuntimeCrate = { ...crate };

  // Remove crate synchronously from board
  state.grid[crate.row][crate.col] = null;
  state.crates.delete(crate.id);
  state.removedMask |= 1n << BigInt(crate.id);

  // Flush chutes immediately if spawn cell cleared
  const spawned = flushChutes(state);

  // Grouped insertion into tray: after last existing item of same fruit, else at end
  let insertIndex = state.tray.length;
  for (let i = state.tray.length - 1; i >= 0; i--) {
    if (state.tray[i].fruit === crate.fruit) {
      insertIndex = i + 1;
      break;
    }
  }
  state.tray.splice(insertIndex, 0, { id: crate.id, fruit: crate.fruit });

  // Synchronous match-3 detection
  let pack: PackEvent | null = null;
  let runStart = -1;
  let runLen = 0;
  for (let i = 0; i < state.tray.length; i++) {
    if (state.tray[i].fruit === crate.fruit) {
      if (runStart === -1) runStart = i;
      runLen++;
      if (runLen === 3) {
        const matched = state.tray.splice(runStart, 3);
        state.packedBoxes += 1;
        pack = {
          fruit: crate.fruit,
          crateIds: [matched[0].id, matched[1].id, matched[2].id],
          slotIndices: [runStart, runStart + 1, runStart + 2],
        };
        break;
      }
    } else {
      runStart = -1;
      runLen = 0;
    }
  }

  state.taps += 1;
  state.peakTrayAfter = Math.max(state.peakTrayAfter, state.tray.length);

  // Evaluate end conditions in exact priority order
  if (getRemainingTotal(state) === 0 && state.tray.length === 0) {
    state.status = 'won';
  } else if (state.tray.length >= state.traySize) {
    state.status = 'lost';
  } else if (getUnblockedCrates(state).length === 0) {
    state.status = 'deadlock';
  }

  return {
    ok: true,
    crate: crateCopy,
    insertIndex,
    pack,
    spawned,
    traySnapshot: state.tray.map((item) => ({ ...item })),
    status: state.status,
  };
}

export function applyTapAtCell(state: GameState, row: number, col: number): MoveResult {
  if (row < 0 || row >= state.rows || col < 0 || col >= state.cols) {
    return { ok: false, reason: 'missing-crate' };
  }
  const occ = state.grid[row][col];
  if (!occ || occ.kind !== 'crate') {
    return { ok: false, reason: 'missing-crate' };
  }
  return applyTap(state, occ.id);
}
