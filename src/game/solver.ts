import { getUnblockedCrates, validateLevel } from './logic';
import { DIR_DELTA, FRUIT_TYPES, GameState, LevelData, SolveReport } from './types';

interface SolverCrate {
  id: number;
  row: number;
  col: number;
  fruitIdx: number;
  initiallyHidden: boolean;
  revealNeighborMask: bigint;
}

interface SolverChute {
  row: number;
  col: number;
  spawnRow: number;
  spawnCol: number;
  dr: number;
  dc: number;
  crateIds: number[];
}

interface CompiledLevel {
  rows: number;
  cols: number;
  traySize: number;
  totalCrates: number;
  crates: SolverCrate[];
  chutes: SolverChute[];
  blockerGrid: Uint8Array; // 1 = static blocker or chute body
  initialGrid: Int16Array; // -1 empty, -2 blocker/chute, >=0 crateId
  crateMasks: bigint[];
  allMask: bigint;
}

function compileLevel(level: LevelData): CompiledLevel {
  const rows = level.rows;
  const cols = level.cols;
  const traySize = level.traySize ?? 7;
  const fruitIndex = new Map<string, number>();
  FRUIT_TYPES.forEach((f, idx) => fruitIndex.set(f, idx));

  const blockerGrid = new Uint8Array(rows * cols);
  const initialGrid = new Int16Array(rows * cols);
  initialGrid.fill(-1);

  for (const b of level.blockers ?? []) {
    const idx = b.row * cols + b.col;
    blockerGrid[idx] = 1;
    initialGrid[idx] = -2;
  }

  const crates: SolverCrate[] = [];
  for (const spec of level.crates) {
    const id = crates.length;
    crates.push({
      id,
      row: spec.row,
      col: spec.col,
      fruitIdx: fruitIndex.get(spec.fruit)!,
      initiallyHidden: Boolean(spec.hidden),
      revealNeighborMask: 0n,
    });
    initialGrid[spec.row * cols + spec.col] = id;
  }

  const chutes: SolverChute[] = (level.chutes ?? []).map((spec) => {
    const [dr, dc] = DIR_DELTA[spec.dir];
    const spawnRow = spec.row + dr;
    const spawnCol = spec.col + dc;
    const bodyIdx = spec.row * cols + spec.col;
    blockerGrid[bodyIdx] = 1;
    initialGrid[bodyIdx] = -2;

    const crateIds: number[] = [];
    for (const fruit of spec.queue) {
      const id = crates.length;
      crates.push({
        id,
        row: spawnRow,
        col: spawnCol,
        fruitIdx: fruitIndex.get(fruit)!,
        initiallyHidden: false,
        revealNeighborMask: 0n,
      });
      crateIds.push(id);
    }

    return {
      row: spec.row,
      col: spec.col,
      spawnRow,
      spawnCol,
      dr,
      dc,
      crateIds,
    };
  });

  // Flush chutes at initial state if spawn cell is empty
  for (const ch of chutes) {
    if (ch.crateIds.length > 0) {
      const sIdx = ch.spawnRow * cols + ch.spawnCol;
      if (initialGrid[sIdx] === -1) {
        initialGrid[sIdx] = ch.crateIds[0];
      }
    }
  }

  const totalCrates = crates.length;
  const crateMasks: bigint[] = new Array(totalCrates);
  let allMask = 0n;
  for (let i = 0; i < totalCrates; i++) {
    const m = 1n << BigInt(i);
    crateMasks[i] = m;
    allMask |= m;
  }

  populateRevealNeighborMasks(crates, crateMasks);

  return {
    rows,
    cols,
    traySize,
    totalCrates,
    crates,
    chutes,
    blockerGrid,
    initialGrid,
    crateMasks,
    allMask,
  };
}

function buildGridFromMask(compiled: CompiledLevel, mask: bigint, outGrid: Int16Array): void {
  const { rows, cols, blockerGrid, crates, chutes, crateMasks } = compiled;
  outGrid.fill(-1);
  for (let i = 0; i < rows * cols; i++) {
    if (blockerGrid[i]) outGrid[i] = -2;
  }

  // Board crates (up to first non-empty chute crate)
  const firstChuteId =
    chutes.find((ch) => ch.crateIds.length > 0)?.crateIds[0] ?? compiled.totalCrates;
  for (let id = 0; id < firstChuteId; id++) {
    if ((mask & crateMasks[id]) === 0n) {
      const c = crates[id];
      outGrid[c.row * cols + c.col] = id;
    }
  }

  // Chute spawn cells: place first unremoved crate in queue if spawn cell is empty
  for (const ch of chutes) {
    const sIdx = ch.spawnRow * cols + ch.spawnCol;
    if (outGrid[sIdx] !== -1) continue;
    for (const id of ch.crateIds) {
      if ((mask & crateMasks[id]) === 0n) {
        outGrid[sIdx] = id;
        break;
      }
    }
  }
}

function populateRevealNeighborMasks(crates: SolverCrate[], crateMasks: bigint[]): void {
  for (let i = 0; i < crates.length; i++) {
    if (!crates[i].initiallyHidden) continue;
    let mask = 0n;
    for (let j = 0; j < crates.length; j++) {
      if (i === j) continue;
      const dist = Math.abs(crates[i].row - crates[j].row) + Math.abs(crates[i].col - crates[j].col);
      if (dist === 1) {
        mask |= crateMasks[j];
      }
    }
    crates[i].revealNeighborMask = mask;
  }
}

function isSolverCrateHidden(compiled: CompiledLevel, id: number, mask: bigint): boolean {
  const c = compiled.crates[id];
  return c.initiallyHidden && (mask & c.revealNeighborMask) === 0n;
}

function getUnblockedIds(compiled: CompiledLevel, grid: Int16Array, mask: bigint): number[] {
  const { rows, cols, totalCrates } = compiled;
  const totalCells = rows * cols;
  const visited = new Uint8Array(totalCells);
  const seenCrate = new Uint8Array(totalCrates);
  const queue = new Int16Array(totalCells);
  let qLen = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r !== 0 && r !== rows - 1 && c !== 0 && c !== cols - 1) continue;
      const idx = r * cols + c;
      const cell = grid[idx];
      if (cell >= 0) {
        seenCrate[cell] = 1;
      } else if (cell === -1 && !visited[idx]) {
        visited[idx] = 1;
        queue[qLen++] = idx;
      }
    }
  }

  let head = 0;
  while (head < qLen) {
    const cur = queue[head++];
    const r = Math.floor(cur / cols);
    const c = cur % cols;

    if (r > 0) {
      const nIdx = cur - cols;
      const cell = grid[nIdx];
      if (cell >= 0) seenCrate[cell] = 1;
      else if (cell === -1 && !visited[nIdx]) {
        visited[nIdx] = 1;
        queue[qLen++] = nIdx;
      }
    }
    if (r + 1 < rows) {
      const nIdx = cur + cols;
      const cell = grid[nIdx];
      if (cell >= 0) seenCrate[cell] = 1;
      else if (cell === -1 && !visited[nIdx]) {
        visited[nIdx] = 1;
        queue[qLen++] = nIdx;
      }
    }
    if (c > 0) {
      const nIdx = cur - 1;
      const cell = grid[nIdx];
      if (cell >= 0) seenCrate[cell] = 1;
      else if (cell === -1 && !visited[nIdx]) {
        visited[nIdx] = 1;
        queue[qLen++] = nIdx;
      }
    }
    if (c + 1 < cols) {
      const nIdx = cur + 1;
      const cell = grid[nIdx];
      if (cell >= 0) seenCrate[cell] = 1;
      else if (cell === -1 && !visited[nIdx]) {
        visited[nIdx] = 1;
        queue[qLen++] = nIdx;
      }
    }
  }

  const ids: number[] = [];
  for (let id = 0; id < totalCrates; id++) {
    if (seenCrate[id] && !isSolverCrateHidden(compiled, id, mask)) {
      ids.push(id);
    }
  }
  return ids;
}

function computeTrayCounts(compiled: CompiledLevel, mask: bigint): { counts: Uint8Array; total: number } {
  const counts = new Uint8Array(FRUIT_TYPES.length);
  for (let id = 0; id < compiled.totalCrates; id++) {
    if ((mask & compiled.crateMasks[id]) !== 0n) {
      counts[compiled.crates[id].fruitIdx]++;
    }
  }
  let total = 0;
  for (let f = 0; f < counts.length; f++) {
    counts[f] = counts[f] % 3;
    total += counts[f];
  }
  return { counts, total };
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SolveOptions {
  rollouts?: number;
  seed?: number;
  maxStates?: number;
  maxPeakStates?: number;
  skipExactPeak?: boolean;
}

export function solveLevel(level: LevelData, opts: SolveOptions = {}): SolveReport {
  const t0 = performance.now();
  const validation = validateLevel(level);
  if (!validation.valid) {
    return {
      valid: false,
      validationErrors: validation.errors,
      solvable: false,
      totalCrates: validation.totalCrates,
      totalBoxes: validation.totalBoxes,
      sampleSolution: [],
      minPeakTray: null,
      minPeakExact: false,
      randomWinRate: 0,
      randomWins: 0,
      rollouts: 0,
      avgTapsToFail: null,
      initialUnblockedCount: 0,
      firstSafeMoves: 0,
      statesExplored: 0,
      truncated: false,
      solveMs: Math.round(performance.now() - t0),
    };
  }

  const rollouts = opts.rollouts ?? 1000;
  const seed = opts.seed ?? 42;
  const maxStates = opts.maxStates ?? 120_000;
  const maxPeakStates = opts.maxPeakStates ?? 120_000;

  const compiled = compileLevel(level);
  const gridBuf = new Int16Array(compiled.rows * compiled.cols);
  const initialUnblocked = getUnblockedIds(compiled, compiled.initialGrid, 0n);

  // 1. Fast feasibility DFS with BigInt bitmask memoization + dominant-move pruning
  const deadMemo = new Set<bigint>();
  const pathStack: number[] = [];
  let statesExplored = 0;
  let truncated: boolean = false;
  let solvable = false;

  const dfsFeasible = (mask: bigint, counts: Uint8Array, trayLen: number): boolean => {
    if (mask === compiled.allMask) return true;
    if (trayLen >= compiled.traySize) return false;
    if (deadMemo.has(mask)) return false;
    if (statesExplored >= maxStates) {
      truncated = true;
      return false;
    }
    statesExplored++;

    buildGridFromMask(compiled, mask, gridBuf);
    const candidates = getUnblockedIds(compiled, gridBuf, mask);
    if (candidates.length === 0) {
      deadMemo.add(mask);
      return false;
    }

    // Dominant move: immediately complete a match-3 if one is available
    for (const id of candidates) {
      const f = compiled.crates[id].fruitIdx;
      if (counts[f] === 2) {
        const nextMask = mask | compiled.crateMasks[id];
        counts[f] = 0;
        pathStack.push(id);
        const ok = dfsFeasible(nextMask, counts, trayLen - 2);
        if (ok) return true;
        pathStack.pop();
        counts[f] = 2;
        deadMemo.add(mask);
        return false;
      }
    }

    // Order moves: prefer fruits already at 1 in tray, then 0
    candidates.sort((a, b) => counts[compiled.crates[b].fruitIdx] - counts[compiled.crates[a].fruitIdx]);

    for (const id of candidates) {
      const f = compiled.crates[id].fruitIdx;
      const prev = counts[f];
      const nextTrayLen = trayLen + 1;
      if (nextTrayLen >= compiled.traySize) continue;

      counts[f] = prev + 1;
      pathStack.push(id);
      if (dfsFeasible(mask | compiled.crateMasks[id], counts, nextTrayLen)) {
        return true;
      }
      pathStack.pop();
      counts[f] = prev;
      if (truncated) return false;
    }

    deadMemo.add(mask);
    return false;
  };

  const initCounts = new Uint8Array(FRUIT_TYPES.length);
  solvable = dfsFeasible(0n, initCounts, 0);
  const sampleSolution = solvable ? [...pathStack] : [];

  // Compute sample solution peak tray as initial upper bound
  let samplePeak = 0;
  if (solvable) {
    const tmp = new Uint8Array(FRUIT_TYPES.length);
    let len = 0;
    for (const id of sampleSolution) {
      const f = compiled.crates[id].fruitIdx;
      if (tmp[f] === 2) {
        tmp[f] = 0;
        len -= 2;
      } else {
        tmp[f]++;
        len++;
      }
      if (len > samplePeak) samplePeak = len;
    }
  }

  // 2. Branch-and-bound DP for minPeakTray
  let minPeakTray: number | null = solvable ? samplePeak : null;
  let minPeakExact = false;

  if (solvable) {
    if (samplePeak <= 1) {
      minPeakExact = true;
    } else if (!opts.skipExactPeak) {
      // Memo maps mask -> best known future peak from that mask; INF = unsolvable
      const INF = 999;
      const peakMemo = new Map<bigint, number>();
      let peakStates = 0;
      let peakTruncated = false;

      const dfsPeak = (mask: bigint, bound: number): number => {
        if (mask === compiled.allMask) return 0;
        const cached = peakMemo.get(mask);
        if (cached !== undefined) return cached;
        if (peakStates >= maxPeakStates) {
          peakTruncated = true;
          return INF;
        }
        peakStates++;

        const { counts, total: trayLen } = computeTrayCounts(compiled, mask);
        if (trayLen >= compiled.traySize) {
          peakMemo.set(mask, INF);
          return INF;
        }

        buildGridFromMask(compiled, mask, gridBuf);
        const candidates = getUnblockedIds(compiled, gridBuf, mask);
        if (candidates.length === 0) {
          peakMemo.set(mask, INF);
          return INF;
        }

        // Dominant move pruning
        for (const id of candidates) {
          const f = compiled.crates[id].fruitIdx;
          if (counts[f] === 2) {
            const nextLen = trayLen - 2;
            const sub = dfsPeak(mask | compiled.crateMasks[id], bound);
            const res = sub >= INF ? INF : Math.max(nextLen, sub);
            if (!peakTruncated) peakMemo.set(mask, res);
            return res;
          }
        }

        candidates.sort((a, b) => counts[compiled.crates[b].fruitIdx] - counts[compiled.crates[a].fruitIdx]);

        let best = INF;
        let currentBound = bound;
        for (const id of candidates) {
          const nextLen = trayLen + 1;
          if (nextLen >= compiled.traySize || nextLen >= currentBound) continue;
          const sub = dfsPeak(mask | compiled.crateMasks[id], currentBound);
          if (peakTruncated) return best;
          const pathPeak = sub >= INF ? INF : Math.max(nextLen, sub);
          if (pathPeak < best) {
            best = pathPeak;
            if (best < currentBound) currentBound = best;
            if (best <= trayLen + 1) break;
          }
        }

        if (!peakTruncated && best < bound) {
          peakMemo.set(mask, best);
        }
        return best;
      };

      const found = dfsPeak(0n, samplePeak);
      if (!peakTruncated) {
        minPeakExact = true;
        if (found < samplePeak) minPeakTray = found;
      } else if (found < samplePeak) {
        minPeakTray = found;
      }
    }
  }

  // 3. First safe moves count (reusing remaining state budget)
  let firstSafeMoves = 0;
  if (solvable) {
    for (const firstId of initialUnblocked) {
      const f = compiled.crates[firstId].fruitIdx;
      const c = new Uint8Array(FRUIT_TYPES.length);
      c[f] = 1;
      const savedTruncated: boolean = truncated;
      truncated = false;
      const localPrevStates = statesExplored;
      // Allow a small per-move budget if previous search nearly exhausted budget
      if (statesExplored >= maxStates) statesExplored = maxStates - 20_000;
      const ok = dfsFeasible(compiled.crateMasks[firstId], c, 1);
      if (ok) firstSafeMoves++;
      truncated = savedTruncated;
      statesExplored = Math.max(statesExplored, localPrevStates);
    }
  }

  // 4. Deterministic Monte Carlo rollouts
  const rng = mulberry32(seed);
  let randomWins = 0;
  let failTapSum = 0;
  let failCount = 0;

  for (let r = 0; r < rollouts; r++) {
    let mask = 0n;
    const counts = new Uint8Array(FRUIT_TYPES.length);
    let trayLen = 0;
    let taps = 0;
    let won = false;

    while (mask !== compiled.allMask) {
      buildGridFromMask(compiled, mask, gridBuf);
      const candidates = getUnblockedIds(compiled, gridBuf, mask);
      if (candidates.length === 0) break;

      const pick = candidates[Math.floor(rng() * candidates.length)];
      const f = compiled.crates[pick].fruitIdx;
      mask |= compiled.crateMasks[pick];
      taps++;

      if (counts[f] === 2) {
        counts[f] = 0;
        trayLen -= 2;
      } else {
        counts[f]++;
        trayLen++;
      }

      if (mask === compiled.allMask && trayLen === 0) {
        won = true;
        break;
      }
      if (trayLen >= compiled.traySize) {
        break;
      }
    }

    if (won) {
      randomWins++;
    } else {
      failCount++;
      failTapSum += taps;
    }
  }

  const randomWinRate = rollouts > 0 ? Number(((randomWins / rollouts) * 100).toFixed(1)) : 0;
  const avgTapsToFail = failCount > 0 ? Number((failTapSum / failCount).toFixed(1)) : null;

  return {
    valid: true,
    validationErrors: [],
    solvable,
    totalCrates: compiled.totalCrates,
    totalBoxes: Math.floor(compiled.totalCrates / 3),
    sampleSolution,
    minPeakTray,
    minPeakExact,
    randomWinRate,
    randomWins,
    rollouts,
    avgTapsToFail,
    initialUnblockedCount: initialUnblocked.length,
    firstSafeMoves,
    statesExplored,
    truncated,
    solveMs: Math.round(performance.now() - t0),
  };
}

/**
 * Fast Monte Carlo win-rate estimator (skips DFS and exact peak search).
 */
export function quickEstimateWinRate(level: LevelData, rollouts = 150, seed = 42): number {
  const compiled = compileLevel(level);
  const gridBuf = new Int16Array(compiled.rows * compiled.cols);
  const rng = mulberry32(seed);
  let wins = 0;

  for (let r = 0; r < rollouts; r++) {
    let mask = 0n;
    const counts = new Uint8Array(FRUIT_TYPES.length);
    let trayLen = 0;

    while (mask !== compiled.allMask) {
      buildGridFromMask(compiled, mask, gridBuf);
      const candidates = getUnblockedIds(compiled, gridBuf, mask);
      if (candidates.length === 0) break;

      const pick = candidates[Math.floor(rng() * candidates.length)];
      const f = compiled.crates[pick].fruitIdx;
      mask |= compiled.crateMasks[pick];

      if (counts[f] === 2) {
        counts[f] = 0;
        trayLen -= 2;
      } else {
        counts[f]++;
        trayLen++;
      }

      if (mask === compiled.allMask && trayLen === 0) {
        wins++;
        break;
      }
      if (trayLen >= compiled.traySize) {
        break;
      }
    }
  }

  return rollouts > 0 ? Number(((wins / rollouts) * 100).toFixed(1)) : 0;
}

/**
 * Finds a guaranteed-winnable unblocked crate ID from an arbitrary mid-game state.
 */
export function findSafeMoveFromState(state: GameState, maxStates = 40_000): number | null {
  if (state.status !== 'playing') return null;
  const unblocked = getUnblockedCrates(state);
  if (unblocked.length === 0) return null;

  const trayCounts = new Uint8Array(FRUIT_TYPES.length);
  const fruitIdxMap = new Map<string, number>();
  FRUIT_TYPES.forEach((f, idx) => fruitIdxMap.set(f, idx));
  for (const item of state.tray) {
    trayCounts[fruitIdxMap.get(item.fruit)!]++;
  }

  // Dominant move: immediate match-3
  for (const c of unblocked) {
    if (trayCounts[fruitIdxMap.get(c.fruit)!] === 2) {
      return c.id;
    }
  }

  // Reconstruct a minimal solver over current remaining crates + chute queues
  const rows = state.rows;
  const cols = state.cols;
  const remainingBoard = Array.from(state.crates.values());
  const localToOrig: number[] = [];
  const crates: SolverCrate[] = [];

  for (const c of remainingBoard) {
    const localId = crates.length;
    localToOrig.push(c.id);
    crates.push({
      id: localId,
      row: c.row,
      col: c.col,
      fruitIdx: fruitIdxMap.get(c.fruit)!,
      initiallyHidden: c.hidden,
      revealNeighborMask: 0n,
    });
  }

  const blockerGrid = new Uint8Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const occ = state.grid[r][c];
      if (occ && (occ.kind === 'blocker' || occ.kind === 'chute')) {
        blockerGrid[r * cols + c] = 1;
      }
    }
  }

  const chutes: SolverChute[] = state.chutes.map((ch) => {
    const [dr, dc] = DIR_DELTA[ch.dir];
    const crateIds: number[] = [];
    for (const q of ch.queue) {
      const localId = crates.length;
      localToOrig.push(q.id);
      crates.push({
        id: localId,
        row: ch.spawnRow,
        col: ch.spawnCol,
        fruitIdx: fruitIdxMap.get(q.fruit)!,
        initiallyHidden: false,
        revealNeighborMask: 0n,
      });
      crateIds.push(localId);
    }
    return {
      row: ch.row,
      col: ch.col,
      spawnRow: ch.spawnRow,
      spawnCol: ch.spawnCol,
      dr,
      dc,
      crateIds,
    };
  });

  const crateMasks = crates.map((_, i) => 1n << BigInt(i));
  let allMask = 0n;
  for (const m of crateMasks) allMask |= m;
  populateRevealNeighborMasks(crates, crateMasks);

  const compiled: CompiledLevel = {
    rows,
    cols,
    traySize: state.traySize,
    totalCrates: crates.length,
    crates,
    chutes,
    blockerGrid,
    initialGrid: new Int16Array(rows * cols),
    crateMasks,
    allMask,
  };

  const gridBuf = new Int16Array(rows * cols);
  const dead = new Set<bigint>();
  let explored = 0;

  const dfs = (mask: bigint, counts: Uint8Array, trayLen: number): number | null => {
    if (mask === allMask) return -1;
    if (trayLen >= compiled.traySize) return null;
    if (dead.has(mask) || explored >= maxStates) return null;
    explored++;

    buildGridFromMask(compiled, mask, gridBuf);
    const candidates = getUnblockedIds(compiled, gridBuf, mask);
    if (candidates.length === 0) {
      dead.add(mask);
      return null;
    }

    for (const id of candidates) {
      const f = crates[id].fruitIdx;
      if (counts[f] === 2) {
        counts[f] = 0;
        const ok = dfs(mask | crateMasks[id], counts, trayLen - 2);
        counts[f] = 2;
        if (ok !== null) return id;
        dead.add(mask);
        return null;
      }
    }

    candidates.sort((a, b) => counts[crates[b].fruitIdx] - counts[crates[a].fruitIdx]);
    for (const id of candidates) {
      const f = crates[id].fruitIdx;
      if (trayLen + 1 >= compiled.traySize) continue;
      counts[f]++;
      const ok = dfs(mask | crateMasks[id], counts, trayLen + 1);
      counts[f]--;
      if (ok !== null) return id;
    }

    dead.add(mask);
    return null;
  };

  const localChoice = dfs(0n, trayCounts, state.tray.length);
  if (localChoice !== null && localChoice >= 0) {
    return localToOrig[localChoice];
  }
  return null;
}
