import './style.css';
import { AssetManager } from './game/assets';
import { GeneratedLevelResult, generateEndlessLevel } from './game/generator';
import {
  applyMagnet,
  applyTap,
  createGameState,
  getRemainingTotal,
  restoreSnapshot,
  snapshotState,
  validateLevel,
} from './game/logic';
import { FruitPackScene } from './game/scene';
import { findSafeMoveFromState, solveLevel } from './game/solver';
import { SoundFX } from './game/sound';
import { GameSnapshot, GameState, LevelData } from './game/types';

type PlayMode = 'campaign' | 'endless' | 'custom';

const STORAGE_CLEARED = 'fruit-pack-cleared';
const STORAGE_ENDLESS_UNLOCKED = 'fruit-pack-endless-unlocked';
const STORAGE_ENDLESS_BEST = 'fruit-pack-endless-best';

const INFINITY_ICON_SVG =
  '<svg class="icon-infinity" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.6 9.5 C8.6 8.3 7.5 7.8 6.2 7.8 C3.8 7.8 2 9.7 2 12 C2 14.3 3.8 16.2 6.2 16.2 C8.2 16.2 9.7 15.1 12 12 C14.3 8.9 15.8 7.8 17.8 7.8 C20.2 7.8 22 9.7 22 12 C22 14.3 20.2 16.2 17.8 16.2 C16.5 16.2 15.4 15.7 14.4 14.5"/></svg>';
const LOCK_ICON_SVG =
  '<svg class="icon-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const RESTART_ICON_SVG =
  '<svg class="icon-ui" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
const SOUND_ON_ICON_SVG =
  '<svg class="icon-ui" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9.5 9.5 0 0 1 0 14"/></svg>';
const SOUND_OFF_ICON_SVG =
  '<svg class="icon-ui" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>';
const SOLVER_ICON_SVG =
  '<svg class="icon-ui" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="9" cy="7" r="2.2" fill="currentColor"/><circle cx="15" cy="12" r="2.2" fill="currentColor"/><circle cx="10" cy="17" r="2.2" fill="currentColor"/></svg>';
const UNDO_ICON_SVG =
  '<svg class="icon-ui" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.2 7.1H20.9A1.5 1.5 0 0 1 22.4 8.6V19A1.5 1.5 0 0 1 19.4 19V10.1H7.2V13.25Q7.2 13.7 6.87 13.4L1.97 8.94Q1.6 8.6 1.97 8.26L6.87 3.8Q7.2 3.5 7.2 3.95Z"/></svg>';
const MAGNET_ICON_SVG =
  '<svg class="icon-ui" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><g transform="translate(-1.2 1.2) rotate(45 10 14.2)"><rect x="4.5" y="6.8" width="3.2" height="2.7" rx="0.3"/><rect x="12.3" y="6.8" width="3.2" height="2.7" rx="0.3"/><path d="M4.5 10.6 H7.7 V14.2 A2.3 2.3 0 0 0 12.3 14.2 V10.6 H15.5 V14.2 A5.5 5.5 0 0 1 4.5 14.2 Z"/></g><polygon points="21.0,1.6 16.7,6.5 18.9,6.5 17.0,11.2 21.6,5.0 19.5,5.0"/></svg>';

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
const btnUndo = document.getElementById('btn-undo') as HTMLButtonElement;
const btnMagnet = document.getElementById('btn-magnet') as HTMLButtonElement;
const iconUndoEl = document.getElementById('icon-undo')!;
const iconMagnetEl = document.getElementById('icon-magnet')!;
const badgeUndoEl = document.getElementById('badge-undo')!;
const badgeMagnetEl = document.getElementById('badge-magnet')!;

const drawerEl = document.getElementById('solver-drawer')!;
const btnCloseDrawer = document.getElementById('btn-close-drawer') as HTMLButtonElement;
const solverValidationEl = document.getElementById('solver-validation')!;
const mSolvableEl = document.getElementById('m-solvable')!;
const mPeakEl = document.getElementById('m-peak')!;
const mWinrateEl = document.getElementById('m-winrate')!;
const mStatesEl = document.getElementById('m-states')!;
const btnHint = document.getElementById('btn-hint') as HTMLButtonElement;
const btnRerunSolver = document.getElementById('btn-rerun-solver') as HTMLButtonElement;
const btnUnlockEndless = document.getElementById('btn-unlock-endless') as HTMLButtonElement;
const jsonEditorEl = document.getElementById('json-editor') as HTMLTextAreaElement;
const jsonStatusEl = document.getElementById('json-status')!;
const btnLoadJson = document.getElementById('btn-load-json') as HTMLButtonElement;
const btnResetJson = document.getElementById('btn-reset-json') as HTMLButtonElement;

const assets = new AssetManager();
const sound = new SoundFX();

const DEFAULT_HINT_TEXT = bottomHintEl.textContent?.trim() ?? '';

function loadClearedLevels(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_CLEARED);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr.filter((x) => typeof x === 'string'));
    }
  } catch {
    // ignore storage errors
  }
  return new Set();
}

function saveClearedLevels(cleared: Set<string>): void {
  try {
    localStorage.setItem(STORAGE_CLEARED, JSON.stringify([...cleared]));
  } catch {
    // ignore storage errors
  }
}

function loadEndlessUnlocked(cleared: Set<string>): boolean {
  try {
    if (localStorage.getItem(STORAGE_ENDLESS_UNLOCKED) === '1') return true;
  } catch {
    // ignore storage errors
  }
  return cleared.has('level-05');
}

function saveEndlessUnlocked(): void {
  try {
    localStorage.setItem(STORAGE_ENDLESS_UNLOCKED, '1');
  } catch {
    // ignore storage errors
  }
}

function loadBestEndless(): number {
  try {
    const n = Number(localStorage.getItem(STORAGE_ENDLESS_BEST) ?? '0');
    if (Number.isInteger(n) && n >= 6) return n;
  } catch {
    // ignore storage errors
  }
  return 0;
}

function saveBestEndless(stage: number): void {
  try {
    localStorage.setItem(STORAGE_ENDLESS_BEST, String(stage));
  } catch {
    // ignore storage errors
  }
}

let levels: LevelData[] = [];
let currentIndex = 0;
let mode: PlayMode = 'campaign';
let activeLevelData: LevelData | null = null;
let gameState: GameState | null = null;
let clearedLevels = loadClearedLevels();
let endlessUnlocked = loadEndlessUnlocked(clearedLevels);
let bestEndlessStage = loadBestEndless();
let endlessStage = Math.max(6, bestEndlessStage >= 6 ? bestEndlessStage + 1 : 6);
let endlessVariant = 0;
let activeEndlessMeta: GeneratedLevelResult | null = null;
let modalTimer: number | null = null;
let toastTimer: number | null = null;
let undoStack: { snapshot: GameSnapshot; crateId: number }[] = [];
let undoCharges = 3;
let magnetCharges = 1;

const scene = new FruitPackScene(mountEl, assets, sound, {
  onCrateTap: (crateId) => handleTap(crateId),
});

function updateMuteLabel(): void {
  const muted = sound.isMuted();
  btnMute.innerHTML = muted ? SOUND_OFF_ICON_SVG : SOUND_ON_ICON_SVG;
  btnMute.title = muted ? 'Sound Off (click to unmute)' : 'Sound On (click to mute)';
  btnMute.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
}

function updateBoosterUi(): void {
  badgeUndoEl.textContent = String(undoCharges);
  badgeMagnetEl.textContent = String(magnetCharges);
  const playing = Boolean(gameState && gameState.status === 'playing');
  btnUndo.disabled = !playing || undoCharges <= 0 || undoStack.length === 0;
  btnMagnet.disabled = !playing || magnetCharges <= 0 || !gameState || getRemainingTotal(gameState) === 0;
}

function updateUnlockButton(): void {
  btnUnlockEndless.classList.toggle('hidden', endlessUnlocked);
}

function showTemporaryHint(message: string, durationMs = 2400): void {
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  bottomHintEl.textContent = message;
  bottomHintEl.classList.remove('hidden');
  toastTimer = window.setTimeout(() => {
    toastTimer = null;
    bottomHintEl.textContent = DEFAULT_HINT_TEXT;
    updateHud();
  }, durationMs);
}

function renderLevelPills(): void {
  levelPillsEl.innerHTML = '';
  levels.forEach((lvl, idx) => {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'level-pill';
    if (mode === 'campaign' && idx === currentIndex) pill.classList.add('active');
    if (clearedLevels.has(lvl.id)) pill.classList.add('cleared');
    pill.textContent = String(idx + 1);
    pill.title = lvl.name;
    pill.addEventListener('click', () => loadLevelIndex(idx));
    levelPillsEl.appendChild(pill);
  });

  const divider = document.createElement('span');
  divider.className = 'level-pill-divider';
  divider.setAttribute('aria-hidden', 'true');
  levelPillsEl.appendChild(divider);

  const endlessPill = document.createElement('button');
  endlessPill.type = 'button';
  endlessPill.className = 'level-pill endless';
  if (mode === 'endless') endlessPill.classList.add('active');
  if (!endlessUnlocked) {
    endlessPill.classList.add('locked');
    endlessPill.innerHTML = `${LOCK_ICON_SVG}${INFINITY_ICON_SVG}`;
    endlessPill.setAttribute('aria-label', 'Endless Mode (locked)');
    endlessPill.title = 'Beat Level 5 to unlock Endless Mode';
  } else {
    endlessPill.innerHTML = INFINITY_ICON_SVG;
    endlessPill.setAttribute('aria-label', 'Endless Mode');
    endlessPill.title =
      bestEndlessStage >= 6
        ? `Endless Mode (Best: Lv ${bestEndlessStage})`
        : 'Endless Mode (Lv 6+)';
  }
  endlessPill.addEventListener('click', () => {
    if (!endlessUnlocked) {
      showTemporaryHint('Beat Level 5 to unlock Endless Mode!');
      return;
    }
    startEndless(endlessStage, endlessVariant);
  });
  levelPillsEl.appendChild(endlessPill);
}

function updateHud(): void {
  if (!gameState) return;
  const totalBoxes = Math.floor(gameState.totalCrates / 3);
  const packed = gameState.packedBoxes;

  if (mode === 'endless') {
    const label =
      bestEndlessStage >= 6
        ? `Lv ${endlessStage} · Best ${bestEndlessStage}`
        : `Lv ${endlessStage} · ${gameState.level.name}`;
    levelTitleEl.innerHTML = `${INFINITY_ICON_SVG} `;
    levelTitleEl.append(document.createTextNode(label));
  } else if (mode === 'custom') {
    levelTitleEl.textContent = `Custom · ${gameState.level.name}`;
  } else {
    levelTitleEl.textContent = `L${currentIndex + 1} · ${gameState.level.name}`;
  }

  boxCounterEl.textContent = `${packed} / ${totalBoxes} boxes`;
  const pct = totalBoxes > 0 ? Math.min(100, (packed / totalBoxes) * 100) : 0;
  boxProgressFillEl.style.width = `${pct}%`;

  if (toastTimer === null) {
    const showHint =
      mode === 'campaign' &&
      currentIndex === 0 &&
      gameState.packedBoxes === 0 &&
      gameState.status === 'playing';
    bottomHintEl.textContent = DEFAULT_HINT_TEXT;
    bottomHintEl.classList.toggle('hidden', !showHint);
  }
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
  btnModalReplay.textContent = 'Replay';

  if (gameState.status === 'won') {
    modalBadgeEl.classList.remove('lost');
    sound.playWin();

    if (mode === 'endless') {
      if (endlessStage > bestEndlessStage) {
        bestEndlessStage = endlessStage;
        saveBestEndless(bestEndlessStage);
      }
      renderLevelPills();
      updateHud();
      modalBadgeEl.textContent = `ENDLESS · STAGE ${endlessStage}`;
      modalTitleEl.textContent = `Stage ${endlessStage} Packed!`;
      modalSubtitleEl.textContent = `Best Endless: Lv ${bestEndlessStage} · ${
        activeEndlessMeta?.fruitCount ?? 5
      } fruits`;
      btnModalPrimary.textContent = `Next Stage (Lv ${endlessStage + 1})`;
    } else if (mode === 'campaign') {
      clearedLevels.add(gameState.level.id);
      saveClearedLevels(clearedLevels);
      const isLast = currentIndex >= levels.length - 1;
      if (isLast && !endlessUnlocked) {
        endlessUnlocked = true;
        saveEndlessUnlocked();
        updateUnlockButton();
      }
      renderLevelPills();
      if (isLast) {
        modalBadgeEl.textContent = 'CAMPAIGN COMPLETE';
        modalTitleEl.textContent = `All ${levels.length} Levels Packed!`;
        modalSubtitleEl.textContent = 'Endless Mode unlocked! Keep packing infinite levels.';
        btnModalPrimary.textContent = `Endless Mode (Lv ${Math.max(6, bestEndlessStage + 1)})`;
      } else {
        modalBadgeEl.textContent = 'LEVEL COMPLETE';
        modalTitleEl.textContent = 'All Packed!';
        modalSubtitleEl.textContent = gameState.level.subtitle ?? 'Every crate shipped cleanly.';
        btnModalPrimary.textContent = 'Next Level';
      }
    } else {
      modalBadgeEl.textContent = 'CUSTOM LEVEL COMPLETE';
      modalTitleEl.textContent = 'All Packed!';
      modalSubtitleEl.textContent = gameState.level.subtitle ?? 'Custom layout cleared.';
      btnModalPrimary.textContent = 'Play Level 1';
    }
  } else {
    modalBadgeEl.classList.add('lost');
    sound.playLose();

    if (mode === 'endless') {
      modalBadgeEl.textContent = 'ENDLESS OVER';
      modalTitleEl.textContent = gameState.status === 'lost' ? 'Tray Full!' : 'Deadlock!';
      modalSubtitleEl.textContent = `Reached Stage ${endlessStage} · Best: ${
        bestEndlessStage >= 6 ? `Lv ${bestEndlessStage}` : 'None'
      }`;
      btnModalPrimary.textContent = `Retry Lv ${endlessStage}`;
      btnModalReplay.textContent = 'New Seed';
    } else {
      modalBadgeEl.textContent = gameState.status === 'lost' ? 'TRAY OVERFLOW' : 'NO MOVES LEFT';
      modalTitleEl.textContent = gameState.status === 'lost' ? 'Tray Full!' : 'Deadlock!';
      modalSubtitleEl.textContent =
        gameState.status === 'lost'
          ? `All ${gameState.traySize} holding slots filled without a match-3.`
          : `${getRemainingTotal(gameState)} crates remain, but every lane is blocked.`;
      btnModalPrimary.textContent = 'Try Again';
    }
  }

  endModalEl.classList.remove('hidden');
}

function handleTap(crateId: number): void {
  if (!gameState || gameState.status !== 'playing') return;
  const preTapSnapshot = snapshotState(gameState);
  const result = applyTap(gameState, crateId);
  if (!result.ok) {
    if (result.reason === 'blocked') {
      scene.animateBlocked(crateId);
    }
    return;
  }

  if (result.pack === null) {
    undoStack.push({ snapshot: preTapSnapshot, crateId });
  } else {
    undoStack = [];
  }

  scene.animateMove(result, gameState);
  updateHud();
  updateBoosterUi();

  if (result.status === 'won') {
    modalTimer = window.setTimeout(() => showEndModal(), 680);
  } else if (result.status === 'lost' || result.status === 'deadlock') {
    modalTimer = window.setTimeout(() => showEndModal(), 340);
  }
}

function handleUndo(): void {
  if (!gameState || !activeLevelData || gameState.status !== 'playing') return;
  if (undoCharges <= 0 || undoStack.length === 0) return;

  const entry = undoStack.pop()!;
  undoCharges -= 1;
  gameState = restoreSnapshot(activeLevelData, entry.snapshot);
  scene.animateUndo(gameState, entry.crateId);
  updateHud();
  updateBoosterUi();
}

function handleMagnet(): void {
  if (!gameState || gameState.status !== 'playing' || magnetCharges <= 0) return;
  const result = applyMagnet(gameState);
  if (!result.ok) return;

  magnetCharges -= 1;
  undoStack = [];
  scene.animateMagnet(result, gameState);
  updateHud();
  updateBoosterUi();

  if (result.status === 'won') {
    modalTimer = window.setTimeout(() => showEndModal(), 740);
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

  const report =
    val.totalCrates > 21
      ? solveLevel(level, { rollouts: 400, seed: 42, maxStates: 25_000, maxPeakStates: 15_000 })
      : solveLevel(level, { rollouts: 1000, seed: 42 });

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

function startLevel(level: LevelData, nextMode: PlayMode): void {
  clearPendingModal();
  mode = nextMode;
  activeLevelData = level;
  gameState = createGameState(level);
  undoStack = [];
  undoCharges = 3;
  magnetCharges = nextMode === 'endless' ? 2 : 1;
  scene.loadState(gameState);
  renderLevelPills();
  updateHud();
  updateBoosterUi();
  jsonEditorEl.value = JSON.stringify(level, null, 2);
  jsonStatusEl.textContent =
    nextMode === 'custom' ? 'Custom loaded' : nextMode === 'endless' ? `Endless Lv ${endlessStage}` : 'Synced';

  if (!drawerEl.classList.contains('hidden')) {
    runAndDisplaySolver(level);
  }
}

function loadLevelIndex(index: number): void {
  if (levels.length === 0) return;
  currentIndex = ((index % levels.length) + levels.length) % levels.length;
  activeEndlessMeta = null;
  startLevel(levels[currentIndex], 'campaign');
}

function startEndless(stage: number, variant = 0): void {
  endlessStage = Math.max(6, Math.floor(stage));
  endlessVariant = variant;
  activeEndlessMeta = generateEndlessLevel(endlessStage, endlessVariant);
  startLevel(activeEndlessMeta.level, 'endless');
}

function restartCurrent(): void {
  if (!activeLevelData) return;
  startLevel(activeLevelData, mode);
}

// Event bindings
btnRestart.addEventListener('click', restartCurrent);
btnUndo.addEventListener('click', handleUndo);
btnMagnet.addEventListener('click', handleMagnet);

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

btnUnlockEndless.addEventListener('click', () => {
  endlessUnlocked = true;
  saveEndlessUnlocked();
  updateUnlockButton();
  startEndless(endlessStage, 0);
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
    startLevel(parsed, 'custom');
    runAndDisplaySolver(parsed);
    jsonStatusEl.textContent = 'Custom JSON active';
  } catch (err) {
    solverValidationEl.className = 'validation-banner invalid';
    solverValidationEl.textContent = `JSON Parse Error: ${(err as Error).message}`;
    jsonStatusEl.textContent = 'Parse error';
  }
});

btnResetJson.addEventListener('click', () => {
  if (mode === 'endless') {
    startEndless(endlessStage, endlessVariant);
  } else {
    loadLevelIndex(currentIndex);
  }
  if (!drawerEl.classList.contains('hidden') && activeLevelData) {
    runAndDisplaySolver(activeLevelData);
  }
});

btnModalPrimary.addEventListener('click', () => {
  if (!gameState) return;
  if (gameState.status === 'won') {
    if (mode === 'endless') {
      startEndless(endlessStage + 1, 0);
    } else if (mode === 'campaign') {
      if (currentIndex >= levels.length - 1) {
        startEndless(Math.max(6, bestEndlessStage >= 6 ? bestEndlessStage + 1 : 6), 0);
      } else {
        loadLevelIndex(currentIndex + 1);
      }
    } else {
      loadLevelIndex(0);
    }
  } else {
    restartCurrent();
  }
});

btnModalReplay.addEventListener('click', () => {
  if (mode === 'endless' && gameState && gameState.status !== 'won') {
    startEndless(endlessStage, endlessVariant + 1);
  } else {
    restartCurrent();
  }
});

window.addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) {
    return;
  }
  if (e.key === 'r' || e.key === 'R') {
    restartCurrent();
  } else if (e.key === 'z' || e.key === 'Z') {
    handleUndo();
  } else if (e.key === 'm' || e.key === 'M') {
    handleMagnet();
  } else if ((e.key === 'Enter' || e.key === ' ') && !endModalEl.classList.contains('hidden')) {
    e.preventDefault();
    btnModalPrimary.click();
  }
});

async function bootstrap(): Promise<void> {
  btnRestart.innerHTML = RESTART_ICON_SVG;
  btnSolver.innerHTML = SOLVER_ICON_SVG;
  iconUndoEl.innerHTML = UNDO_ICON_SVG;
  iconMagnetEl.innerHTML = MAGNET_ICON_SVG;
  updateMuteLabel();
  updateUnlockButton();
  updateBoosterUi();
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
