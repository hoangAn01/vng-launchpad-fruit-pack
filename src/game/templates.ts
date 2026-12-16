import { BlockerSpec, DIR_DELTA, Direction, GridPos } from './types';

export interface LayoutTemplate {
  id: string;
  name: string;
  minStage: number;
  maxStage: number;
  chuteQueueLen: number;
  grid: readonly string[];
}

export interface ParsedChuteSlot {
  row: number;
  col: number;
  dir: Direction;
  spawnRow: number;
  spawnCol: number;
  queueLen: number;
}

export interface ParsedTemplate {
  rows: number;
  cols: number;
  crateSlots: GridPos[];
  blockers: BlockerSpec[];
  chutes: ParsedChuteSlot[];
}

const CHAR_TO_DIR: Record<string, Direction | undefined> = {
  '^': 'up',
  v: 'down',
  '<': 'left',
  '>': 'right',
};

export const LAYOUT_TEMPLATES: readonly LayoutTemplate[] = [
  {
    id: 'double-chute-5x5',
    name: 'Twin Chutes',
    minStage: 6,
    maxStage: 7,
    chuteQueueLen: 3,
    grid: [
      '#v#v#',
      '#...#',
      '_..._',
      '#...#',
      '#...#',
    ],
  },
  {
    id: 'twin-bays-5x6',
    name: 'Twin Bays',
    minStage: 6,
    maxStage: 9,
    chuteQueueLen: 3,
    grid: [
      '#v##v#',
      '#....#',
      '..##..',
      '#....#',
      '#..#.#',
    ],
  },
  {
    id: 'courtyard-5x6',
    name: 'Courtyard',
    minStage: 7,
    maxStage: 11,
    chuteQueueLen: 3,
    grid: [
      '#v..v#',
      '#....#',
      '#....#',
      '#....#',
      '#....#',
    ],
  },
  {
    id: 'crossroads-6x6',
    name: 'Crossroads',
    minStage: 8,
    maxStage: 13,
    chuteQueueLen: 3,
    grid: [
      '##..##',
      '#....#',
      '>.##.<',
      '..##..',
      '#....#',
      '##..##',
    ],
  },
  {
    id: 'vault-6x6',
    name: 'The Vault',
    minStage: 10,
    maxStage: 9999,
    chuteQueueLen: 3,
    grid: [
      '#v.#v#',
      '#....#',
      '#....#',
      '......',
      '#....#',
      '##..##',
    ],
  },
  {
    id: 'warehouse-6x7',
    name: 'Grand Warehouse',
    minStage: 13,
    maxStage: 9999,
    chuteQueueLen: 3,
    grid: [
      '#v#v#v#',
      '#.....#',
      '#.#.#.#',
      '.......',
      '#.#.#.#',
      '#.#.#.#',
    ],
  },
] as const;

export function parseLayoutTemplate(tpl: LayoutTemplate): ParsedTemplate {
  const rows = tpl.grid.length;
  const cols = tpl.grid[0]?.length ?? 0;
  const crateSlots: GridPos[] = [];
  const blockers: BlockerSpec[] = [];
  const chutes: ParsedChuteSlot[] = [];

  for (let r = 0; r < rows; r++) {
    const line = tpl.grid[r];
    if (line.length !== cols) {
      throw new Error(`Template "${tpl.id}" row ${r} length ${line.length} !== ${cols}`);
    }
    for (let c = 0; c < cols; c++) {
      const ch = line[c];
      if (ch === '#') {
        blockers.push({ row: r, col: c });
      } else if (ch === '.') {
        crateSlots.push({ row: r, col: c });
      } else if (ch === '_') {
        // Empty open floor cell
      } else {
        const dir = CHAR_TO_DIR[ch];
        if (!dir) {
          throw new Error(`Template "${tpl.id}" has unknown symbol "${ch}" at (${r},${c})`);
        }
        const [dr, dc] = DIR_DELTA[dir];
        chutes.push({
          row: r,
          col: c,
          dir,
          spawnRow: r + dr,
          spawnCol: c + dc,
          queueLen: tpl.chuteQueueLen,
        });
      }
    }
  }

  return { rows, cols, crateSlots, blockers, chutes };
}
