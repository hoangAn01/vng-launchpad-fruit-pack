import {
  CellOccupant,
  DIR_DELTA,
  DIRECTIONS,
  Direction,
  ExitRoute,
  FRUIT_TYPES,
  FruitType,
  GameSnapshot,
  GameState,
  GridPos,
  LevelData,
  MagnetPulledItem,
  MagnetResult,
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
    if (cr.hidden !== undefined && typeof cr.hidden !== 'boolean') {
      errors.push(`Crate #${idx} "hidden" must be a boolean.`);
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
      hidden: Boolean(spec.hidden),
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
      hidden: false,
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

export function getBorderExitDir(rows: number, cols: number, row: number, col: number): Direction | null {
  if (row === 0) return 'up';
  if (row === rows - 1) return 'down';
  if (col === 0) return 'left';
  if (col === cols - 1) return 'right';
  return null;
}

export function getExitRoute(state: GameState, crate: RuntimeCrate): ExitRoute | null {
  const { rows, cols, grid } = state;
  const directDir = getBorderExitDir(rows, cols, crate.row, crate.col);
  if (directDir !== null) {
    return { path: [], exitDir: directDir };
  }

  const total = rows * cols;
  const visited = new Uint8Array(total);
  const parent = new Int16Array(total);
  parent.fill(-1);
  const queue: number[] = [];

  for (const dir of DIRECTIONS) {
    const [dr, dc] = DIR_DELTA[dir];
    const nr = crate.row + dr;
    const nc = crate.col + dc;
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
    if (grid[nr][nc] !== null) continue;
    const idx = nr * cols + nc;
    if (visited[idx]) continue;
    visited[idx] = 1;
    queue.push(idx);
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const r = Math.floor(cur / cols);
    const c = cur % cols;
    const exitDir = getBorderExitDir(rows, cols, r, c);
    if (exitDir !== null) {
      const path: GridPos[] = [];
      let p = cur;
      while (p !== -1) {
        path.push({ row: Math.floor(p / cols), col: p % cols });
        p = parent[p];
      }
      path.reverse();
      return { path, exitDir };
    }

    for (const dir of DIRECTIONS) {
      const [dr, dc] = DIR_DELTA[dir];
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (grid[nr][nc] !== null) continue;
      const nIdx = nr * cols + nc;
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;
      parent[nIdx] = cur;
      queue.push(nIdx);
    }
  }

  return null;
}

export function isCrateUnblocked(state: GameState, crateId: number): boolean {
  const crate = state.crates.get(crateId);
  if (!crate || crate.hidden) return false;
  return getExitRoute(state, crate) !== null;
}

export function getExitPathCells(state: GameState, crate: RuntimeCrate): GridPos[] {
  if (crate.hidden) return [];
  return getExitRoute(state, crate)?.path ?? [];
}

export function getUnblockedCrates(state: GameState): RuntimeCrate[] {
  const { rows, cols, grid, crates } = state;
  const visited = new Uint8Array(rows * cols);
  const accessibleIds = new Set<number>();
  const queue: number[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r !== 0 && r !== rows - 1 && c !== 0 && c !== cols - 1) continue;
      const occ = grid[r][c];
      if (occ?.kind === 'crate') {
        accessibleIds.add(occ.id);
      } else if (occ === null) {
        const idx = r * cols + c;
        if (!visited[idx]) {
          visited[idx] = 1;
          queue.push(idx);
        }
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const r = Math.floor(cur / cols);
    const c = cur % cols;
    for (const dir of DIRECTIONS) {
      const [dr, dc] = DIR_DELTA[dir];
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const nOcc = grid[nr][nc];
      if (nOcc?.kind === 'crate') {
        accessibleIds.add(nOcc.id);
      } else if (nOcc === null) {
        const nIdx = nr * cols + nc;
        if (!visited[nIdx]) {
          visited[nIdx] = 1;
          queue.push(nIdx);
        }
      }
    }
  }

  const result: RuntimeCrate[] = [];
  for (const id of accessibleIds) {
    const cr = crates.get(id);
    if (cr && !cr.hidden) result.push(cr);
  }
  result.sort((a, b) => a.id - b.id);
  return result;
}

function revealAdjacentHidden(state: GameState, row: number, col: number, seen: Set<number>): void {
  for (const dir of DIRECTIONS) {
    const [dr, dc] = DIR_DELTA[dir];
    const nr = row + dr;
    const nc = col + dc;
    if (nr < 0 || nr >= state.rows || nc < 0 || nc >= state.cols) continue;
    const occ = state.grid[nr][nc];
    if (occ?.kind === 'crate') {
      const neighbor = state.crates.get(occ.id);
      if (neighbor && neighbor.hidden) {
        neighbor.hidden = false;
        seen.add(neighbor.id);
      }
    }
  }
}

export function applyTap(state: GameState, crateId: number): MoveResult {
  if (state.status !== 'playing') {
    return { ok: false, reason: 'not-playing' };
  }

  const crate = state.crates.get(crateId);
  if (!crate) {
    return { ok: false, reason: 'missing-crate' };
  }
  if (crate.hidden) {
    return { ok: false, reason: 'blocked' };
  }

  const route = getExitRoute(state, crate);
  if (route === null) {
    return { ok: false, reason: 'blocked' };
  }

  const crateCopy: RuntimeCrate = { ...crate };

  // Remove crate synchronously from board
  state.grid[crate.row][crate.col] = null;
  state.crates.delete(crate.id);
  state.removedMask |= 1n << BigInt(crate.id);

  // Reveal orthogonally adjacent mystery (?) crates before flushing chutes
  const revealedSet = new Set<number>();
  revealAdjacentHidden(state, crate.row, crate.col, revealedSet);
  const revealedIds = Array.from(revealedSet).sort((a, b) => a - b);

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
    exitPath: route.path,
    exitDir: route.exitDir,
    pack,
    spawned,
    revealedIds,
    traySnapshot: state.tray.map((item) => ({ ...item })),
    status: state.status,
  };
}

export function snapshotState(state: GameState): GameSnapshot {
  return {
    crates: Array.from(state.crates.values()).map((c) => ({ ...c })),
    grid: state.grid.map((row) => row.map((cell) => (cell ? { ...cell } : null))),
    chutes: state.chutes.map((ch) => ({
      ...ch,
      queue: ch.queue.map((q) => ({ ...q })),
    })),
    tray: state.tray.map((item) => ({ ...item })),
    removedMask: state.removedMask,
    packedBoxes: state.packedBoxes,
    taps: state.taps,
    peakTrayAfter: state.peakTrayAfter,
    status: state.status,
  };
}

export function restoreSnapshot(level: LevelData, snap: GameSnapshot): GameState {
  const crates = new Map<number, RuntimeCrate>();
  for (const c of snap.crates) {
    crates.set(c.id, { ...c });
  }
  return {
    level,
    rows: level.rows,
    cols: level.cols,
    traySize: level.traySize ?? 7,
    crates,
    grid: snap.grid.map((row) => row.map((cell) => (cell ? { ...cell } : null))),
    chutes: snap.chutes.map((ch) => ({
      ...ch,
      queue: ch.queue.map((q) => ({ ...q })),
    })),
    tray: snap.tray.map((item) => ({ ...item })),
    removedMask: snap.removedMask,
    totalCrates: crates.size + snap.chutes.reduce((s, ch) => s + ch.queue.length, 0) + snap.packedBoxes * 3 + snap.tray.length,
    packedBoxes: snap.packedBoxes,
    taps: snap.taps,
    peakTrayAfter: snap.peakTrayAfter,
    status: snap.status,
  };
}

export function applyMagnet(state: GameState): MagnetResult {
  if (state.status !== 'playing') {
    return { ok: false, reason: 'not-playing' };
  }
  if (getRemainingTotal(state) === 0) {
    return { ok: false, reason: 'no-target' };
  }

  let targetFruit: FruitType | null = null;
  if (state.tray.length > 0) {
    const counts = new Map<FruitType, { count: number; firstIdx: number }>();
    state.tray.forEach((item, idx) => {
      const prev = counts.get(item.fruit);
      if (prev) prev.count += 1;
      else counts.set(item.fruit, { count: 1, firstIdx: idx });
    });
    let bestCount = -1;
    let bestIdx = Infinity;
    for (const [f, info] of counts.entries()) {
      if (info.count > bestCount || (info.count === bestCount && info.firstIdx < bestIdx)) {
        bestCount = info.count;
        bestIdx = info.firstIdx;
        targetFruit = f;
      }
    }
  } else {
    const firstOpen = getUnblockedCrates(state)[0];
    if (firstOpen) {
      targetFruit = firstOpen.fruit;
    } else {
      const anyBoard = state.crates.values().next().value;
      targetFruit = anyBoard?.fruit ?? state.chutes.find((c) => c.queue.length > 0)?.queue[0]?.fruit ?? null;
    }
  }

  if (!targetFruit) {
    return { ok: false, reason: 'no-target' };
  }

  const trayMatches: { id: number; index: number }[] = [];
  state.tray.forEach((item, idx) => {
    if (item.fruit === targetFruit) {
      trayMatches.push({ id: item.id, index: idx });
    }
  });
  const need = Math.max(0, 3 - trayMatches.length);
  const anchorSlotIndex =
    trayMatches.length > 0 ? trayMatches[0].index : Math.floor(state.traySize / 2);

  const unblockedSet = new Set(getUnblockedCrates(state).map((c) => c.id));
  const visibleBoard: RuntimeCrate[] = [];
  const hiddenBoard: RuntimeCrate[] = [];
  for (const c of state.crates.values()) {
    if (c.fruit !== targetFruit) continue;
    if (c.hidden) hiddenBoard.push(c);
    else visibleBoard.push(c);
  }

  // Prefer trapped visible crates first, then accessible visible crates, then hidden crates
  visibleBoard.sort((a, b) => {
    const aOpen = unblockedSet.has(a.id) ? 1 : 0;
    const bOpen = unblockedSet.has(b.id) ? 1 : 0;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return a.id - b.id;
  });
  hiddenBoard.sort((a, b) => a.id - b.id);

  const pulled: MagnetPulledItem[] = [];
  const revealedSet = new Set<number>();

  const takeBoardCrate = (c: RuntimeCrate): void => {
    pulled.push({
      id: c.id,
      source: 'board',
      row: c.row,
      col: c.col,
      wasHidden: c.hidden,
    });
    state.grid[c.row][c.col] = null;
    state.crates.delete(c.id);
    state.removedMask |= 1n << BigInt(c.id);
    revealAdjacentHidden(state, c.row, c.col, revealedSet);
  };

  for (const c of visibleBoard) {
    if (pulled.length >= need) break;
    takeBoardCrate(c);
  }
  for (const c of hiddenBoard) {
    if (pulled.length >= need) break;
    takeBoardCrate(c);
  }
  if (pulled.length < need) {
    for (const ch of state.chutes) {
      for (let i = 0; i < ch.queue.length && pulled.length < need; ) {
        const q = ch.queue[i];
        if (q.fruit === targetFruit) {
          ch.queue.splice(i, 1);
          state.removedMask |= 1n << BigInt(q.id);
          pulled.push({
            id: q.id,
            source: 'chute',
            row: ch.row,
            col: ch.col,
          });
        } else {
          i++;
        }
      }
      if (pulled.length >= need) break;
    }
  }

  // Filter any pulled crate IDs out of revealedSet just in case
  for (const p of pulled) revealedSet.delete(p.id);
  const revealedIds = Array.from(revealedSet).sort((a, b) => a - b);

  // Remove matched tray items
  const trayCrateIds = trayMatches.map((m) => m.id);
  const removeSet = new Set(trayCrateIds);
  state.tray = state.tray.filter((item) => !removeSet.has(item.id));
  state.packedBoxes += 1;

  // Flush chutes if spawn cells cleared
  const spawned = flushChutes(state);

  if (getRemainingTotal(state) === 0 && state.tray.length === 0) {
    state.status = 'won';
  } else if (state.tray.length >= state.traySize) {
    state.status = 'lost';
  } else if (getUnblockedCrates(state).length === 0) {
    state.status = 'deadlock';
  }

  return {
    ok: true,
    fruit: targetFruit,
    trayCrateIds,
    pulled,
    anchorSlotIndex,
    spawned,
    revealedIds,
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
