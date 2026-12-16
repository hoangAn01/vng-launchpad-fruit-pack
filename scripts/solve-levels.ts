import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { solveLevel } from '../src/game/solver';
import { LevelData } from '../src/game/types';

const levelsDir = resolve(process.cwd(), 'public', 'levels');
const indexPath = join(levelsDir, 'index.json');
const filenames = JSON.parse(readFileSync(indexPath, 'utf8')) as string[];

console.log(`Checking ${filenames.length} levels in ${levelsDir}...\n`);

const rows: Record<string, string | number>[] = [];
let allOk = true;

for (const file of filenames) {
  const level = JSON.parse(readFileSync(join(levelsDir, file), 'utf8')) as LevelData;
  const report = solveLevel(level, { rollouts: 1000, seed: 42 });

  if (!report.valid || !report.solvable) {
    allOk = false;
  }

  rows.push({
    File: file,
    Name: level.name,
    Grid: `${level.rows}x${level.cols}`,
    Crates: report.totalCrates,
    Boxes: report.totalBoxes,
    Valid: report.valid ? 'YES' : 'NO',
    Solvable: report.solvable ? 'YES' : 'NO',
    Unblocked0: report.initialUnblockedCount,
    Safe0: report.firstSafeMoves,
    MinPeak: report.minPeakTray !== null ? `${report.minPeakTray}${report.minPeakExact ? '' : '*'}` : '-',
    WinRate: `${report.randomWinRate.toFixed(1)}%`,
    States: report.statesExplored,
    TimeMs: report.solveMs,
  });

  if (!report.valid) {
    console.error(`Validation errors in ${file}:`, report.validationErrors);
  }
}

console.table(rows);

if (!allOk) {
  console.error('\nERROR: One or more levels failed validation or are unsolvable.');
  process.exit(1);
}

console.log('\nAll levels are valid and solvable.');
