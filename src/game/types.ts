export type FruitType =
  | 'strawberry'
  | 'banana'
  | 'grapes'
  | 'avocado'
  | 'orange'
  | 'peach'
  | 'pineapple'
  | 'apple';

export type Direction = 'up' | 'down' | 'left' | 'right';

export const FRUIT_TYPES: readonly FruitType[] = [
  'strawberry',
  'banana',
  'grapes',
  'avocado',
  'orange',
  'peach',
  'pineapple',
  'apple',
] as const;

export const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'] as const;

export const DIR_DELTA: Record<Direction, readonly [number, number]> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
};

export interface FruitMeta {
  type: FruitType;
  label: string;
  shortLabel: string;
  accentHex: string;
  padHex: string;
  darkHex: string;
}

export const FRUIT_META: Record<FruitType, FruitMeta> = {
  strawberry: {
    type: 'strawberry',
    label: 'Strawberry',
    shortLabel: 'STRAWBERRY',
    accentHex: '#e6495c',
    padHex: '#ffd7dc',
    darkHex: '#8d1c2b',
  },
  banana: {
    type: 'banana',
    label: 'Banana',
    shortLabel: 'BANANA',
    accentHex: '#eab308',
    padHex: '#fef1b8',
    darkHex: '#7a5700',
  },
  grapes: {
    type: 'grapes',
    label: 'Grapes',
    shortLabel: 'GRAPES',
    accentHex: '#8b5cf6',
    padHex: '#e8dcff',
    darkHex: '#4c2694',
  },
  avocado: {
    type: 'avocado',
    label: 'Avocado',
    shortLabel: 'AVOCADO',
    accentHex: '#4d9b48',
    padHex: '#d9f2d3',
    darkHex: '#255a21',
  },
  orange: {
    type: 'orange',
    label: 'Orange',
    shortLabel: 'ORANGE',
    accentHex: '#f97316',
    padHex: '#ffe0c4',
    darkHex: '#8f3a04',
  },
  peach: {
    type: 'peach',
    label: 'Peach',
    shortLabel: 'PEACH',
    accentHex: '#ec4899',
    padHex: '#fce7f3',
    darkHex: '#8e283c',
  },
  pineapple: {
    type: 'pineapple',
    label: 'Pineapple',
    shortLabel: 'PINEAPPLE',
    accentHex: '#d99016',
    padHex: '#fce8be',
    darkHex: '#6f4600',
  },
  apple: {
    type: 'apple',
    label: 'Green Apple',
    shortLabel: 'APPLE',
    accentHex: '#74b816',
    padHex: '#e9fac8',
    darkHex: '#2b4c09',
  },
};

export interface CrateSpec {
  row: number;
  col: number;
  fruit: FruitType;
  hidden?: boolean;
}

export interface BlockerSpec {
  row: number;
  col: number;
}

export interface ChuteSpec {
  row: number;
  col: number;
  dir: Direction;
  queue: FruitType[];
}

export interface LevelData {
  id: string;
  name: string;
  subtitle?: string;
  rows: number;
  cols: number;
  traySize?: number;
  crates: CrateSpec[];
  blockers?: BlockerSpec[];
  chutes?: ChuteSpec[];
}

export interface RuntimeCrate {
  id: number;
  row: number;
  col: number;
  fruit: FruitType;
  hidden: boolean;
  source: 'board' | 'chute';
  chuteIndex?: number;
}

export interface RuntimeChute {
  index: number;
  row: number;
  col: number;
  dir: Direction;
  spawnRow: number;
  spawnCol: number;
  queue: RuntimeCrate[];
}

export interface TrayItem {
  id: number;
  fruit: FruitType;
}

export type CellOccupant =
  | { kind: 'crate'; id: number }
  | { kind: 'blocker' }
  | { kind: 'chute'; index: number };

export type GameStatus = 'playing' | 'won' | 'lost' | 'deadlock';

export interface GameState {
  level: LevelData;
  rows: number;
  cols: number;
  traySize: number;
  crates: Map<number, RuntimeCrate>;
  grid: (CellOccupant | null)[][];
  chutes: RuntimeChute[];
  tray: TrayItem[];
  removedMask: bigint;
  totalCrates: number;
  packedBoxes: number;
  taps: number;
  peakTrayAfter: number;
  status: GameStatus;
}

export interface GridPos {
  row: number;
  col: number;
}

export interface ExitRoute {
  path: GridPos[];
  exitDir: Direction;
}

export interface PackEvent {
  fruit: FruitType;
  crateIds: [number, number, number];
  slotIndices: [number, number, number];
}

export interface SpawnEvent {
  chuteIndex: number;
  from: GridPos;
  crate: RuntimeCrate;
  remainingInChute: number;
}

export type MoveResult =
  | {
      ok: true;
      crate: RuntimeCrate;
      insertIndex: number;
      exitPath: GridPos[];
      exitDir: Direction;
      pack: PackEvent | null;
      spawned: SpawnEvent[];
      revealedIds: number[];
      traySnapshot: TrayItem[];
      status: GameStatus;
    }
  | {
      ok: false;
      reason: 'not-playing' | 'missing-crate' | 'blocked';
    };

export interface GameSnapshot {
  crates: RuntimeCrate[];
  grid: (CellOccupant | null)[][];
  chutes: RuntimeChute[];
  tray: TrayItem[];
  removedMask: bigint;
  packedBoxes: number;
  taps: number;
  peakTrayAfter: number;
  status: GameStatus;
}

export interface MagnetPulledItem {
  id: number;
  source: 'board' | 'chute';
  row: number;
  col: number;
  wasHidden?: boolean;
}

export type MagnetResult =
  | {
      ok: true;
      fruit: FruitType;
      trayCrateIds: number[];
      pulled: MagnetPulledItem[];
      anchorSlotIndex: number;
      spawned: SpawnEvent[];
      revealedIds: number[];
      traySnapshot: TrayItem[];
      status: GameStatus;
    }
  | {
      ok: false;
      reason: 'not-playing' | 'no-target';
    };

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  totalCrates: number;
  totalBoxes: number;
  fruitCounts: Partial<Record<FruitType, number>>;
}

export interface SolveReport {
  valid: boolean;
  validationErrors: string[];
  solvable: boolean;
  totalCrates: number;
  totalBoxes: number;
  sampleSolution: number[];
  minPeakTray: number | null;
  minPeakExact: boolean;
  randomWinRate: number;
  randomWins: number;
  rollouts: number;
  avgTapsToFail: number | null;
  initialUnblockedCount: number;
  firstSafeMoves: number;
  statesExplored: number;
  truncated: boolean;
  solveMs: number;
}
