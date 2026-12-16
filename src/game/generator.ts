import { mulberry32, quickEstimateWinRate } from './solver';
import { LAYOUT_TEMPLATES, LayoutTemplate, parseLayoutTemplate } from './templates';
import { ChuteSpec, CrateSpec, FRUIT_TYPES, FruitType, LevelData } from './types';

export interface EndlessConfig {
  stage: number;
  fruitCount: number;
  targetWinRate: number;
  spreadBias: number;
  candidates: number;
  hiddenCount: number;
  extraChuteBoxes: number;
}

export interface GeneratedLevelResult {
  level: LevelData;
  stage: number;
  seed: number;
  guaranteedSolution: number[];
  estimatedWinRate: number;
  templateId: string;
  fruitCount: number;
}

export function getEndlessConfig(stage: number): EndlessConfig {
  const s = Math.max(6, Math.floor(stage));
  const hiddenCount = s <= 7 ? 0 : s <= 10 ? 2 : s <= 12 ? 3 : s === 13 ? 4 : s <= 16 ? 5 : 6;
  const extraChuteBoxes = s <= 13 ? 0 : s <= 16 ? 1 : 2;
  if (s === 6) {
    return {
      stage: s,
      fruitCount: 5,
      targetWinRate: 20,
      spreadBias: 0.62,
      candidates: 5,
      hiddenCount,
      extraChuteBoxes,
    };
  }
  if (s <= 9) {
    return {
      stage: s,
      fruitCount: 6,
      targetWinRate: 16 - (s - 7) * 2,
      spreadBias: 0.72,
      candidates: 5,
      hiddenCount,
      extraChuteBoxes,
    };
  }
  if (s <= 12) {
    return {
      stage: s,
      fruitCount: 7,
      targetWinRate: 10 - (s - 10),
      spreadBias: 0.8,
      candidates: 5,
      hiddenCount,
      extraChuteBoxes,
    };
  }
  return {
    stage: s,
    fruitCount: s >= 15 ? 8 : 7,
    targetWinRate: Math.max(4, 8 - Math.floor((s - 13) / 3)),
    spreadBias: 0.88,
    candidates: 5,
    hiddenCount,
    extraChuteBoxes,
  };
}

function collectUnblockedIds(rows: number, cols: number, totalCrates: number, grid: Int16Array): number[] {
  const totalCells = rows * cols;
  const visited = new Uint8Array(totalCells);
  const seen = new Uint8Array(totalCrates);
  const queue = new Int16Array(totalCells);
  let qLen = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r !== 0 && r !== rows - 1 && c !== 0 && c !== cols - 1) continue;
      const idx = r * cols + c;
      const cell = grid[idx];
      if (cell >= 0) {
        seen[cell] = 1;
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
      if (cell >= 0) seen[cell] = 1;
      else if (cell === -1 && !visited[nIdx]) {
        visited[nIdx] = 1;
        queue[qLen++] = nIdx;
      }
    }
    if (r + 1 < rows) {
      const nIdx = cur + cols;
      const cell = grid[nIdx];
      if (cell >= 0) seen[cell] = 1;
      else if (cell === -1 && !visited[nIdx]) {
        visited[nIdx] = 1;
        queue[qLen++] = nIdx;
      }
    }
    if (c > 0) {
      const nIdx = cur - 1;
      const cell = grid[nIdx];
      if (cell >= 0) seen[cell] = 1;
      else if (cell === -1 && !visited[nIdx]) {
        visited[nIdx] = 1;
        queue[qLen++] = nIdx;
      }
    }
    if (c + 1 < cols) {
      const nIdx = cur + 1;
      const cell = grid[nIdx];
      if (cell >= 0) seen[cell] = 1;
      else if (cell === -1 && !visited[nIdx]) {
        visited[nIdx] = 1;
        queue[qLen++] = nIdx;
      }
    }
  }

  const out: number[] = [];
  for (let id = 0; id < totalCrates; id++) {
    if (seen[id]) out.push(id);
  }
  return out;
}

function buildCandidate(
  stage: number,
  seed: number,
  tpl: LayoutTemplate,
  cfg: EndlessConfig
): Omit<GeneratedLevelResult, 'estimatedWinRate'> {
  const parsed = parseLayoutTemplate(tpl);
  const { rows, cols, crateSlots, blockers, chutes } = parsed;
  const traySize = 7;
  const rng = mulberry32(seed);

  const boardCount = crateSlots.length;
  const chuteCount = chutes.length;
  const extraCrates = chuteCount > 0 ? cfg.extraChuteBoxes * 3 : 0;
  const chuteIds: number[][] = [];
  let totalCrates = boardCount;
  for (let ci = 0; ci < chuteCount; ci++) {
    const bonus = Math.floor(extraCrates / chuteCount) + (ci < extraCrates % chuteCount ? 1 : 0);
    const qLen = chutes[ci].queueLen + bonus;
    const ids: number[] = [];
    for (let i = 0; i < qLen; i++) {
      ids.push(totalCrates++);
    }
    chuteIds.push(ids);
  }

  const slotRow = new Int16Array(totalCrates);
  const slotCol = new Int16Array(totalCrates);
  const grid = new Int16Array(rows * cols);
  grid.fill(-1);

  for (const b of blockers) {
    grid[b.row * cols + b.col] = -2;
  }
  for (let i = 0; i < boardCount; i++) {
    const s = crateSlots[i];
    slotRow[i] = s.row;
    slotCol[i] = s.col;
    grid[s.row * cols + s.col] = i;
  }

  const chuteNext = new Int16Array(chutes.length);
  const spawnMap = new Map<number, number>();
  for (let ci = 0; ci < chutes.length; ci++) {
    const ch = chutes[ci];
    grid[ch.row * cols + ch.col] = -2;
    const sIdx = ch.spawnRow * cols + ch.spawnCol;
    spawnMap.set(sIdx, ci);
    for (const qId of chuteIds[ci]) {
      slotRow[qId] = ch.spawnRow;
      slotCol[qId] = ch.spawnCol;
    }
    if (grid[sIdx] === -1 && chuteIds[ci].length > 0) {
      grid[sIdx] = chuteIds[ci][chuteNext[ci]++];
    }
  }

  // Phase 1: Valid BFS peeling order
  const order: number[] = [];
  while (order.length < totalCrates) {
    const unblocked = collectUnblockedIds(rows, cols, totalCrates, grid);
    if (unblocked.length === 0) {
      throw new Error(`Template "${tpl.id}" produced deadlock during constructive peel.`);
    }

    let pickedId: number;
    if (stage >= 8 && unblocked.length > 1) {
      const weights = unblocked.map((id) => {
        const r = slotRow[id];
        const c = slotCol[id];
        const borderDist = Math.min(r, rows - 1 - r, c, cols - 1 - c);
        return 1 + borderDist * 0.35;
      });
      const sum = weights.reduce((a, b) => a + b, 0);
      let roll = rng() * sum;
      pickedId = unblocked[unblocked.length - 1];
      for (let i = 0; i < unblocked.length; i++) {
        roll -= weights[i];
        if (roll <= 0) {
          pickedId = unblocked[i];
          break;
        }
      }
    } else {
      pickedId = unblocked[Math.floor(rng() * unblocked.length)];
    }

    order.push(pickedId);
    const cellIdx = slotRow[pickedId] * cols + slotCol[pickedId];
    grid[cellIdx] = -1;

    const ci = spawnMap.get(cellIdx);
    if (ci !== undefined && chuteNext[ci] < chuteIds[ci].length) {
      grid[cellIdx] = chuteIds[ci][chuteNext[ci]++];
    }
  }

  // Phase 2: Pigeonhole-safe fruit assignment along order
  const totalBoxes = Math.floor(totalCrates / 3);
  const actualFruitCount = Math.min(cfg.fruitCount, totalBoxes, FRUIT_TYPES.length);
  const activeFruits = FRUIT_TYPES.slice(0, actualFruitCount);

  const boxCounts = new Int16Array(actualFruitCount);
  const baseBoxes = Math.floor(totalBoxes / actualFruitCount);
  boxCounts.fill(baseBoxes);
  const extraOrder = Array.from({ length: actualFruitCount }, (_, i) => i);
  for (let i = extraOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [extraOrder[i], extraOrder[j]] = [extraOrder[j], extraOrder[i]];
  }
  for (let k = 0; k < totalBoxes % actualFruitCount; k++) {
    boxCounts[extraOrder[k]]++;
  }

  const remainingPool = new Int16Array(actualFruitCount);
  for (let f = 0; f < actualFruitCount; f++) {
    remainingPool[f] = boxCounts[f] * 3;
  }

  const simTray = new Uint8Array(actualFruitCount);
  let simTrayLen = 0;
  const maxDistinctOpen = traySize - 2; // 5 for traySize 7
  const assignedFruit = new Uint8Array(totalCrates);

  const pickRand = (arr: number[]): number => arr[Math.floor(rng() * arr.length)];

  for (const id of order) {
    const twos: number[] = [];
    const ones: number[] = [];
    const zeros: number[] = [];
    for (let f = 0; f < actualFruitCount; f++) {
      if (remainingPool[f] <= 0) continue;
      if (simTray[f] === 2) twos.push(f);
      else if (simTray[f] === 1) ones.push(f);
      else zeros.push(f);
    }

    const activeOpen = twos.length + ones.length;
    let chosen: number;

    if (simTrayLen >= traySize - 1) {
      // At 6/7 slots, Pigeonhole guarantees twos.length >= 1
      chosen = pickRand(twos);
    } else if (activeOpen >= maxDistinctOpen) {
      // Never exceed 5 distinct open colors in tray
      if (ones.length > 0 && (twos.length === 0 || rng() < cfg.spreadBias)) {
        chosen = pickRand(ones);
      } else {
        chosen = twos.length > 0 ? pickRand(twos) : pickRand(ones);
      }
    } else if (rng() < cfg.spreadBias) {
      if (zeros.length > 0 && ones.length > 0) {
        chosen = rng() < 0.55 ? pickRand(zeros) : pickRand(ones);
      } else if (zeros.length > 0) {
        chosen = pickRand(zeros);
      } else if (ones.length > 0) {
        chosen = pickRand(ones);
      } else {
        chosen = pickRand(twos);
      }
    } else if (twos.length > 0) {
      chosen = pickRand(twos);
    } else if (ones.length > 0) {
      chosen = pickRand(ones);
    } else {
      chosen = pickRand(zeros);
    }

    assignedFruit[id] = chosen;
    remainingPool[chosen]--;
    if (simTray[chosen] === 2) {
      simTray[chosen] = 0;
      simTrayLen -= 2;
    } else {
      simTray[chosen]++;
      simTrayLen += 1;
    }
  }

  // Phase 3: Mark mystery (?) crates (Lv 8+) only where an orthogonal neighbor precedes it in order
  const hiddenFlags = new Uint8Array(boardCount);
  let hiddenPlaced = 0;
  if (cfg.hiddenCount > 0) {
    const orderPos = new Int16Array(totalCrates);
    for (let i = 0; i < order.length; i++) {
      orderPos[order[i]] = i;
    }

    const eligibleHidden: number[] = [];
    for (let id = 0; id < boardCount; id++) {
      if (orderPos[id] < 3) continue;
      let hasEarlierNeighbor = false;
      for (let adj = 0; adj < totalCrates; adj++) {
        if (adj === id) continue;
        const dist = Math.abs(slotRow[id] - slotRow[adj]) + Math.abs(slotCol[id] - slotCol[adj]);
        if (dist === 1 && orderPos[adj] < orderPos[id]) {
          hasEarlierNeighbor = true;
          break;
        }
      }
      if (hasEarlierNeighbor) {
        eligibleHidden.push(id);
      }
    }

    for (let i = eligibleHidden.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [eligibleHidden[i], eligibleHidden[j]] = [eligibleHidden[j], eligibleHidden[i]];
    }
    const targetHidden = Math.min(cfg.hiddenCount, eligibleHidden.length);
    for (let i = 0; i < targetHidden; i++) {
      hiddenFlags[eligibleHidden[i]] = 1;
      hiddenPlaced++;
    }
  }

  const crates: CrateSpec[] = crateSlots.map((slot, i) =>
    hiddenFlags[i]
      ? { row: slot.row, col: slot.col, fruit: activeFruits[assignedFruit[i]], hidden: true }
      : { row: slot.row, col: slot.col, fruit: activeFruits[assignedFruit[i]] }
  );

  const levelChutes: ChuteSpec[] = chutes.map((ch, ci) => ({
    row: ch.row,
    col: ch.col,
    dir: ch.dir,
    queue: chuteIds[ci].map((qId): FruitType => activeFruits[assignedFruit[qId]]),
  }));

  const level: LevelData = {
    id: `endless-${stage}`,
    name: tpl.name,
    subtitle:
      hiddenPlaced > 0
        ? `Seed #${seed >>> 0} · ${actualFruitCount} fruits · ${hiddenPlaced} ?`
        : `Seed #${seed >>> 0} · ${actualFruitCount} fruits`,
    rows,
    cols,
    traySize,
    blockers,
    chutes: levelChutes,
    crates,
  };

  return {
    level,
    stage,
    seed: seed >>> 0,
    guaranteedSolution: order,
    templateId: tpl.id,
    fruitCount: actualFruitCount,
  };
}

export function generateEndlessLevel(stage: number, variant = 0): GeneratedLevelResult {
  const cfg = getEndlessConfig(stage);
  const eligible = LAYOUT_TEMPLATES.filter((t) => cfg.stage >= t.minStage && cfg.stage <= t.maxStage);
  const pool = eligible.length > 0 ? eligible : LAYOUT_TEMPLATES;
  const baseSeed = (Math.imul(cfg.stage, 2654435761) ^ Math.imul(variant + 1, 2246822519)) >>> 0;

  let best: GeneratedLevelResult | null = null;
  let bestScore = Infinity;

  for (let attempt = 0; attempt < cfg.candidates; attempt++) {
    const seed = (baseSeed + Math.imul(attempt, 1013904223)) >>> 0;
    const tpl = pool[(cfg.stage + variant + attempt) % pool.length];
    const candidate = buildCandidate(cfg.stage, seed, tpl, cfg);
    const est = quickEstimateWinRate(candidate.level, 150, (seed ^ 0x9e3779b9) >>> 0);
    const score = Math.abs(est - cfg.targetWinRate) + (est === 0 ? 15 : 0);

    if (score < bestScore) {
      bestScore = score;
      best = { ...candidate, estimatedWinRate: est };
    }
  }

  return best!;
}
