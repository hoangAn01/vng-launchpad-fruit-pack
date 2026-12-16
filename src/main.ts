import './style.css';
import { AssetManager } from './game/assets';
import { createGameState, applyTap, getRemainingTotal, validateLevel } from './game/logic';
import { FruitPackScene } from './game/scene';
import { findSafeMoveFromState, solveLevel } from './game/solver';
import { SoundFX } from './game/sound';
import { GameState, LevelData } from './game/types';

const mountEl = document.getElementById('canvas-mount')!;
const levelPillsEl = document.getElementById('level-pills')!;
const levelTitleEl = document.getElementById('level-title')!;
const boxCounterEl = document.getElementById('box-counter')!;
const boxProgressFillEl = document.getElementById('box-progress-fill')!;
const bottomHintEl = document.getElementById('bottom-hint')!;
const loadingOverlayEl = document.getElementById('loading-overlay')!;

const endModalEl = document.getElementById('end-modal')!;
const modalBadgeEl = document.getElementById('modal-badge')!;
const modalTitleEl = document.getElementById('modal-title')!;
const modalSubtitleEl = document.getElementById('modal-subtitle')!;
const statBoxesEl = document.getElementById('stat-boxes')!;
const statTapsEl = document.getElementById('stat-taps')!;
const statPeakEl = document.getElementById('stat-peak')!;
const btnModalPrimary = document.getElementById('btn-modal-primary') as HTMLButtonElement;
const btnModalReplay = document.getElementById('btn-modal-replay') as HTMLButtonElement;

const btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnSolver = document.getElementById('btn-solver') as HTMLButtonElement;

const drawerEl = document.getElementById('solver-drawer')!;
const btnCloseDrawer = document.getElementById('btn-close-drawer') as HTMLButtonElement;
const solverValidationEl = document.getElementById('solver-validation')!;
const mSolvableEl = document.getElementById('m-solvable')!;
const mPeakEl = document.getElementById('m-peak')!;
const mWinrateEl = document.getElementById('m-winrate')!;
const mStatesEl = document.getElementById('m-states')!;
const btnHint = document.getElementById('btn-hint') as HTMLButtonElement;
const btnRerunSolver = document.getElementById('btn-rerun-solver') as HTMLButtonElement;
const jsonEditorEl = document.getElementById('json-editor') as HTMLTextAreaElement;
const jsonStatusEl = document.getElementById('json-status')!;
const btnLoadJson = document.getElementById('btn-load-json') as HTMLButtonElement;
const btnResetJson = document.getElementById('btn-reset-json') as HTMLButtonElement;

const assets = new AssetManager();
const sound = new SoundFX();

let levels: LevelData[] = [];
let currentIndex = 0;
let activeLevelData: LevelData | null = null;
let gameState: GameState | null = null;
let clearedLevels = new Set<string>();
let modalTimer: number | null = null;
let isCustomJsonActive = false;

const scene = new FruitPackScene(mountEl, assets, sound, {
  onCrateTap: (crateId) => handleTap(crateId),
});

function updateMuteLabel(): void {
  btnMute.textContent = sound.isMuted() ? 'Muted' : 'Sound On';
}

function renderLevelPills(): void {
  levelPillsEl.innerHTML = '';
  levels.forEach((lvl, idx) => {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'level-pill';
    if (idx === currentIndex && !isCustomJsonActive) pill.classList.add('active');
    if (clearedLevels.has(lvl.id)) pill.classList.add('cleared');
    pill.textContent = String(idx + 1);
    pill.title = lvl.name;
    pill.addEventListener('click', () => loadLevelIndex(idx));
    levelPillsEl.appendChild(pill);
  });
}

function updateHud(): void {
  if (!gameState) return;
  const totalBoxes = Math.floor(gameState.totalCrates / 3);
  const packed = gameState.packedBoxes;
  const titlePrefix = isCustomJsonActive ? 'Custom' : `L${currentIndex + 1}`;
  levelTitleEl.textContent = `${titlePrefix} · ${gameState.level.name}`;
  boxCounterEl.textContent = `${packed} / ${totalBoxes} boxes`;
  const pct = totalBoxes > 0 ? Math.min(100, (packed / totalBoxes) * 100) : 0;
  boxProgressFillEl.style.width = `${pct}%`;

  const showHint = !isCustomJsonActive && currentIndex === 0 && gameState.packedBoxes === 0 && gameState.status === 'playing';
  bottomHintEl.classList.toggle('hidden', !showHint);
}

function clearPendingModal(): void {
  if (modalTimer !== null) {
    window.clearTimeout(modalTimer);
    modalTimer = null;
  }
  endModalEl.classList.add('hidden');
}

function showEndModal(): void {
  if (!gameState) return;
  const totalBoxes = Math.floor(gameState.totalCrates / 3);
  statBoxesEl.textContent = `${gameState.packedBoxes} / ${totalBoxes}`;
  statTapsEl.textContent = String(gameState.taps);
  statPeakEl.textContent = `${gameState.peakTrayAfter} / ${gameState.traySize}`;

  if (gameState.status === 'won') {
    clearedLevels.add(gameState.level.id);
    renderLevelPills();
    modalBadgeEl.textContent = 'LEVEL COMPLETE';
    modalBadgeEl.classList.remove('lost');
    const isLast = currentIndex >= levels.length - 1 || isCustomJsonActive;
    modalTitleEl.textContent = isLast ? 'All Levels Packed!' : 'All Packed!';
    modalSubtitleEl.textContent = gameState.level.subtitle ?? 'Every crate shipped cleanly.';
    btnModalPrimary.textContent = isLast ? 'Play Level 1' : 'Next Level';
    sound.playWin();
  } else if (gameState.status === 'lost') {
    modalBadgeEl.textContent = 'TRAY OVERFLOW';
    modalBadgeEl.classList.add('lost');
    modalTitleEl.textContent = 'Tray Full!';
    modalSubtitleEl.textContent = `All ${gameState.traySize} holding slots filled without a match-3.`;
    btnModalPrimary.textContent = 'Try Again';
    sound.playLose();
  } else {
    modalBadgeEl.textContent = 'NO MOVES LEFT';
    modalBadgeEl.classList.add('lost');
    modalTitleEl.textContent = 'Deadlock!';
    modalSubtitleEl.textContent = `${getRemainingTotal(gameState)} crates remain, but every lane is blocked.`;
    btnModalPrimary.textContent = 'Try Again';
    sound.playLose();
  }

  endModalEl.classList.remove('hidden');
}

function handleTap(crateId: number): void {
  if (!gameState || gameState.status !== 'playing') return;
  const result = applyTap(gameState, crateId);
  if (!result.ok) {
    if (result.reason === 'blocked') {
      scene.animateBlocked(crateId, result.blockerPos);
    }
    return;
  }

  scene.animateMove(result, gameState);
  updateHud();

  if (result.status === 'won') {
    // Let the final cardboard box close & zip out before popping the win modal
    modalTimer = window.setTimeout(() => showEndModal(), 680);
  } else if (result.status === 'lost' || result.status === 'deadlock') {
    modalTimer = window.setTimeout(() => showEndModal(), 340);
  }
}

function runAndDisplaySolver(level: LevelData): void {
  const val = validateLevel(level);
  if (!val.valid) {
    solverValidationEl.className = 'validation-banner invalid';
    solverValidationEl.textContent = `Invalid: ${val.errors[0]}`;
    mSolvableEl.textContent = 'Invalid';
    mPeakEl.textContent = '—';
    mWinrateEl.textContent = '—';
    mStatesEl.textContent = '—';
    return;
  }

  const report = solveLevel(level, { rollouts: 1000, seed: 42 });

  solverValidationEl.className = 'validation-banner valid';
  solverValidationEl.textContent = `Valid · ${report.totalCrates} crates (${report.totalBoxes} boxes)`;

  mSolvableEl.textContent = report.solvable ? 'Yes' : 'No (Deadlock)';
  mSolvableEl.style.color = report.solvable ? '#1f7a39' : '#b91c1c';
  mPeakEl.textContent =
    report.minPeakTray !== null
      ? `${report.minPeakTray} / ${level.traySize ?? 7}${report.minPeakExact ? '' : ' (ub)'}`
      : '—';
  mWinrateEl.textContent = `${report.randomWinRate.toFixed(1)}% (${report.randomWins}/${report.rollouts})`;
  mStatesEl.textContent = `${report.statesExplored.toLocaleString()} · ${report.solveMs}ms`;
}

function startLevel(level: LevelData, custom = false): void {
  clearPendingModal();
  isCustomJsonActive = custom;
  activeLevelData = level;
  gameState = createGameState(level);
  scene.loadState(gameState);
  renderLevelPills();
  updateHud();
  jsonEditorEl.value = JSON.stringify(level, null, 2);
  jsonStatusEl.textContent = custom ? 'Custom loaded' : 'Synced';

  if (!drawerEl.classList.contains('hidden')) {
    runAndDisplaySolver(level);
  }
}

function loadLevelIndex(index: number): void {
  if (levels.length === 0) return;
  currentIndex = ((index % levels.length) + levels.length) % levels.length;
  startLevel(levels[currentIndex], false);
}

function restartCurrent(): void {
  if (!activeLevelData) return;
  startLevel(activeLevelData, isCustomJsonActive);
}

// Event bindings
btnRestart.addEventListener('click', restartCurrent);

btnMute.addEventListener('click', () => {
  sound.setMuted(!sound.isMuted());
  updateMuteLabel();
});

btnSolver.addEventListener('click', () => {
  const opening = drawerEl.classList.contains('hidden');
  drawerEl.classList.toggle('hidden', !opening);
  if (opening && activeLevelData) {
    runAndDisplaySolver(activeLevelData);
  }
});

btnCloseDrawer.addEventListener('click', () => {
  drawerEl.classList.add('hidden');
});

btnRerunSolver.addEventListener('click', () => {
  if (activeLevelData) {
    runAndDisplaySolver(activeLevelData);
  }
});

btnHint.addEventListener('click', () => {
  if (!gameState || gameState.status !== 'playing') return;
  const safeId = findSafeMoveFromState(gameState);
  if (safeId !== null) {
    scene.highlightHint(safeId);
    jsonStatusEl.textContent = `Hint: crate #${safeId}`;
  } else {
    scene.highlightHint(null);
    jsonStatusEl.textContent = 'No winnable move from current state';
  }
});

btnLoadJson.addEventListener('click', () => {
  try {
    const parsed = JSON.parse(jsonEditorEl.value) as LevelData;
    const val = validateLevel(parsed);
    if (!val.valid) {
      solverValidationEl.className = 'validation-banner invalid';
      solverValidationEl.textContent = val.errors.join(' ');
      jsonStatusEl.textContent = 'Validation failed';
      return;
    }
    startLevel(parsed, true);
    runAndDisplaySolver(parsed);
    jsonStatusEl.textContent = 'Custom JSON active';
  } catch (err) {
    solverValidationEl.className = 'validation-banner invalid';
    solverValidationEl.textContent = `JSON Parse Error: ${(err as Error).message}`;
    jsonStatusEl.textContent = 'Parse error';
  }
});

btnResetJson.addEventListener('click', () => {
  loadLevelIndex(currentIndex);
  if (!drawerEl.classList.contains('hidden') && activeLevelData) {
    runAndDisplaySolver(activeLevelData);
  }
});

btnModalPrimary.addEventListener('click', () => {
  if (!gameState) return;
  if (gameState.status === 'won') {
    if (isCustomJsonActive || currentIndex >= levels.length - 1) {
      loadLevelIndex(0);
    } else {
      loadLevelIndex(currentIndex + 1);
    }
  } else {
    restartCurrent();
  }
});

btnModalReplay.addEventListener('click', restartCurrent);

window.addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) {
    return;
  }
  if (e.key === 'r' || e.key === 'R') {
    restartCurrent();
  } else if ((e.key === 'Enter' || e.key === ' ') && !endModalEl.classList.contains('hidden')) {
    e.preventDefault();
    btnModalPrimary.click();
  }
});

async function bootstrap(): Promise<void> {
  updateMuteLabel();
  const base = import.meta.env.BASE_URL;

  try {
    const [indexRes] = await Promise.all([
      fetch(`${base}levels/index.json`),
      assets.loadAll(),
    ]);
    if (!indexRes.ok) {
      throw new Error(`Failed to fetch levels/index.json (${indexRes.status})`);
    }
    const filenames = (await indexRes.json()) as string[];
    const loadedLevels = await Promise.all(
      filenames.map(async (file) => {
        const res = await fetch(`${base}levels/${file}`);
        if (!res.ok) throw new Error(`Failed to load ${file}`);
        return (await res.json()) as LevelData;
      })
    );
    levels = loadedLevels;
    loadingOverlayEl.classList.add('hidden');
    loadLevelIndex(0);
  } catch (err) {
    console.error(err);
    loadingOverlayEl.querySelector('h2')!.textContent = 'Load Error';
    loadingOverlayEl.querySelector('p')!.textContent = (err as Error).message;
  }
}

bootstrap();
