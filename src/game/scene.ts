import * as THREE from 'three';
import { AssetManager, CardboardBoxRig } from './assets';
import { getExitPathCells, isCrateUnblocked } from './logic';
import { SoundFX } from './sound';
import {
  DIR_DELTA,
  Direction,
  FRUIT_META,
  FruitType,
  GameState,
  GridPos,
  MoveResult,
  RuntimeCrate,
} from './types';

const CELL = 1.0;
const SLOT_SPACING = 0.94;
const CRATE_FRUIT_Y = 0.14;
const TRAY_FRUIT_Y = 0.18;

function dirToYaw(dir: Direction): number {
  switch (dir) {
    case 'up':
      return 0;
    case 'down':
      return Math.PI;
    case 'left':
      return Math.PI / 2;
    case 'right':
      return -Math.PI / 2;
  }
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutBack(t: number): number {
  const c1 = 1.70158;
  const c2 = c1 * 1.525;
  return t < 0.5
    ? (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2
    : (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2;
}

interface CrateVisual {
  id: number;
  fruit: FruitType;
  dir: Direction;
  row: number;
  col: number;
  group: THREE.Group;
  palletGroup: THREE.Group;
  padMesh: THREE.Mesh;
  padMat: THREE.MeshStandardMaterial;
  wedgeMat: THREE.MeshStandardMaterial;
  fruitMesh: THREE.Group;
  unblocked: boolean;
  spawnAnim?: {
    fromX: number;
    fromZ: number;
    toX: number;
    toZ: number;
    elapsed: number;
    duration: number;
  };
  bumpAnim?: {
    dx: number;
    dz: number;
    elapsed: number;
    duration: number;
  };
}

interface ChuteVisual {
  index: number;
  group: THREE.Group;
  badgeMat: THREE.MeshBasicMaterial;
}

interface ExitingPalletAnim {
  group: THREE.Group;
  dx: number;
  dz: number;
  elapsed: number;
  duration: number;
}

interface ActiveTrayFruit {
  id: number;
  fruit: FruitType;
  mesh: THREE.Group;
  slotIndex: number;
  flying: boolean;
  startPos: THREE.Vector3;
  elapsed: number;
  duration: number;
}

interface PackingBoxAnim {
  rig: CardboardBoxRig;
  fruit: FruitType;
  items: {
    mesh: THREE.Group;
    startPos: THREE.Vector3;
    targetOffset: THREE.Vector3;
  }[];
  anchorPos: THREE.Vector3;
  elapsed: number;
  sprite: THREE.Sprite;
  spriteMat: THREE.SpriteMaterial;
  burstSpawned: boolean;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  elapsed: number;
  duration: number;
}

export interface SceneCallbacks {
  onCrateTap: (crateId: number) => void;
}

export class FruitPackScene {
  private container: HTMLElement;
  private assets: AssetManager;
  private sound: SoundFX;
  private callbacks: SceneCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private dirLight: THREE.DirectionalLight;

  private worldRoot = new THREE.Group();
  private boardGroup = new THREE.Group();
  private cratesGroup = new THREE.Group();
  private trayGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private pathDotsGroup = new THREE.Group();
  private hintRing: THREE.Mesh;
  private hintMat: THREE.MeshBasicMaterial;

  private crateVisuals = new Map<number, CrateVisual>();
  private chuteVisuals = new Map<number, ChuteVisual>();
  private exitingPallets: ExitingPalletAnim[] = [];
  private activeTrayFruits = new Map<number, ActiveTrayFruit>();
  private packingBoxes: PackingBoxAnim[] = [];
  private particles: BurstParticle[] = [];
  private slotHighlightMats: THREE.MeshStandardMaterial[] = [];

  private currentState: GameState | null = null;
  private rows = 4;
  private cols = 4;
  private traySize = 7;
  private boardOffsetZ = -0.85;
  private trayZ = 2.4;

  private hoveredCrateId: number | null = null;
  private hintedCrateId: number | null = null;
  private shakeTimer = 0;
  private camBaseLook = new THREE.Vector3(0, 0, 0.35);

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private pointerNdc = new THREE.Vector2();
  private hitPoint = new THREE.Vector3();

  private rafId = 0;
  private lastTime = performance.now();
  private disposed = false;

  constructor(
    container: HTMLElement,
    assets: AssetManager,
    sound: SoundFX,
    callbacks: SceneCallbacks
  ) {
    this.container = container;
    this.assets = assets;
    this.sound = sound;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#f6efe2');

    this.camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 80);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    // Lighting: warm cozy sunlit studio
    const hemi = new THREE.HemisphereLight('#fffaf0', '#d8be9e', 1.15);
    this.scene.add(hemi);

    this.dirLight = new THREE.DirectionalLight('#fff4de', 1.25);
    this.dirLight.position.set(5.5, 13, 6.5);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = 35;
    this.dirLight.shadow.camera.left = -7;
    this.dirLight.shadow.camera.right = 7;
    this.dirLight.shadow.camera.top = 7;
    this.dirLight.shadow.camera.bottom = -7;
    this.dirLight.shadow.bias = -0.0006;
    this.scene.add(this.dirLight);

    const rimLight = new THREE.DirectionalLight('#ffe6c7', 0.35);
    rimLight.position.set(-6, 6, -5);
    this.scene.add(rimLight);

    // Subtle tabletop backdrop plane to catch shadows softly
    const tablePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.ShadowMaterial({ opacity: 0.12 })
    );
    tablePlane.rotation.x = -Math.PI / 2;
    tablePlane.position.y = -0.18;
    tablePlane.receiveShadow = true;
    this.scene.add(tablePlane);

    this.scene.add(this.worldRoot);
    this.worldRoot.add(this.boardGroup);
    this.worldRoot.add(this.cratesGroup);
    this.worldRoot.add(this.trayGroup);
    this.worldRoot.add(this.fxGroup);
    this.worldRoot.add(this.pathDotsGroup);

    this.hintMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    this.hintRing = new THREE.Mesh(new THREE.RingGeometry(0.41, 0.5, 32), this.hintMat);
    this.hintRing.rotation.x = -Math.PI / 2;
    this.hintRing.position.y = 0.04;
    this.hintRing.visible = false;
    this.worldRoot.add(this.hintRing);

    this.bindEvents();
    this.handleResize();
    this.tick();
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerleave', this.onPointerLeave);
    window.addEventListener('resize', this.handleResize);
  }

  private gridToWorld(row: number, col: number): { x: number; z: number } {
    const x = (col - (this.cols - 1) / 2) * CELL;
    const z = (row - (this.rows - 1) / 2) * CELL + this.boardOffsetZ;
    return { x, z };
  }

  private slotToWorld(slotIndex: number): { x: number; z: number } {
    const x = (slotIndex - (this.traySize - 1) / 2) * SLOT_SPACING;
    return { x, z: this.trayZ };
  }

  private raycastCell(clientX: number, clientY: number): GridPos | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this.hitPoint);
    if (!hit) return null;

    const col = Math.round(this.hitPoint.x / CELL + (this.cols - 1) / 2);
    const row = Math.round((this.hitPoint.z - this.boardOffsetZ) / CELL + (this.rows - 1) / 2);
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
      return null;
    }
    return { row, col };
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!this.currentState) return;
    const cell = this.raycastCell(e.clientX, e.clientY);
    if (!cell) return;

    const occ = this.currentState.grid[cell.row]?.[cell.col];
    if (occ && occ.kind === 'crate') {
      this.callbacks.onCrateTap(occ.id);
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' || !this.currentState) return;
    const cell = this.raycastCell(e.clientX, e.clientY);
    let nextHover: number | null = null;
    if (cell) {
      const occ = this.currentState.grid[cell.row]?.[cell.col];
      if (occ && occ.kind === 'crate') {
        nextHover = occ.id;
      }
    }
    if (nextHover !== this.hoveredCrateId) {
      this.hoveredCrateId = nextHover;
      this.refreshHoverPreview();
    }
    const visual = nextHover !== null ? this.crateVisuals.get(nextHover) : undefined;
    this.renderer.domElement.style.cursor = visual?.unblocked ? 'pointer' : 'default';
  };

  private onPointerLeave = (): void => {
    if (this.hoveredCrateId !== null) {
      this.hoveredCrateId = null;
      this.refreshHoverPreview();
    }
    this.renderer.domElement.style.cursor = 'default';
  };

  private refreshHoverPreview(): void {
    this.clearGroup(this.pathDotsGroup);
    if (!this.currentState || this.hoveredCrateId === null) return;
    const crate = this.currentState.crates.get(this.hoveredCrateId);
    if (!crate) return;
    const visual = this.crateVisuals.get(crate.id);
    if (!visual || !visual.unblocked) return;

    const cells = getExitPathCells(this.currentState, crate);
    const meta = FRUIT_META[crate.fruit];
    const dotGeo = new THREE.SphereGeometry(0.085, 10, 10);
    const dotMat = new THREE.MeshBasicMaterial({
      color: meta.accentHex,
      transparent: true,
      opacity: 0.72,
    });

    for (const c of cells) {
      const { x, z } = this.gridToWorld(c.row, c.col);
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.position.set(x, 0.08, z);
      this.pathDotsGroup.add(dot);
    }

    // One edge dot just past the exit edge
    const [dr, dc] = DIR_DELTA[crate.dir];
    const last = cells.length > 0 ? cells[cells.length - 1] : { row: crate.row, col: crate.col };
    const { x, z } = this.gridToWorld(last.row + dr * 0.75, last.col + dc * 0.75);
    const arrowDot = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 4), dotMat);
    arrowDot.position.set(x, 0.12, z);
    arrowDot.rotation.order = 'YXZ';
    arrowDot.rotation.set(-Math.PI / 2, dirToYaw(crate.dir), 0);
    this.pathDotsGroup.add(arrowDot);
  }

  loadState(state: GameState): void {
    this.currentState = state;
    this.rows = state.rows;
    this.cols = state.cols;
    this.traySize = state.traySize;
    this.hoveredCrateId = null;
    this.hintedCrateId = null;
    this.hintRing.visible = false;

    const boardHalfD = (this.rows * CELL) / 2;
    this.boardOffsetZ = -0.78;
    this.trayZ = this.boardOffsetZ + boardHalfD + 1.48;

    this.clearDynamicVisuals();
    this.buildBoardAndTray(state);
    this.buildInitialCratesAndChutes(state);
    this.refreshUnblockedStates(state);
    this.updateTraySlotAlerts(state);
    this.fitCamera();
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[group.children.length - 1];
      group.remove(child);
    }
  }

  private clearDynamicVisuals(): void {
    this.clearGroup(this.boardGroup);
    this.clearGroup(this.cratesGroup);
    this.clearGroup(this.trayGroup);
    this.clearGroup(this.fxGroup);
    this.clearGroup(this.pathDotsGroup);
    this.crateVisuals.clear();
    this.chuteVisuals.clear();
    this.exitingPallets = [];
    this.activeTrayFruits.clear();
    this.packingBoxes = [];
    this.particles = [];
    this.slotHighlightMats = [];
  }

  private buildBoardAndTray(state: GameState): void {
    const boardW = this.cols * CELL;
    const boardD = this.rows * CELL;
    const framePad = 0.34;

    // Oak outer frame
    const frameGeo = new THREE.BoxGeometry(boardW + framePad * 2, 0.26, boardD + framePad * 2);
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#c99762',
      roughness: 0.78,
      flatShading: true,
    });
    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.position.set(0, -0.15, this.boardOffsetZ);
    frame.receiveShadow = true;
    frame.castShadow = true;
    this.boardGroup.add(frame);

    // Checkered sorting tiles
    const lightTileMat = new THREE.MeshStandardMaterial({ color: '#faf4e8', roughness: 0.88 });
    const altTileMat = new THREE.MeshStandardMaterial({ color: '#efe3cd', roughness: 0.88 });
    const tileGeo = new THREE.BoxGeometry(CELL * 0.94, 0.04, CELL * 0.94);

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const { x, z } = this.gridToWorld(r, c);
        const tile = new THREE.Mesh(tileGeo, (r + c) % 2 === 0 ? lightTileMat : altTileMat);
        tile.position.set(x, -0.02, z);
        tile.receiveShadow = true;
        this.boardGroup.add(tile);
      }
    }

    // Static wooden crate blockers
    for (const b of state.level.blockers ?? []) {
      const { x, z } = this.gridToWorld(b.row, b.col);
      const crateMesh = this.assets.cloneWoodenCrate();
      crateMesh.position.set(x, 0, z);
      this.boardGroup.add(crateMesh);
    }

    // Tray shelf below the board
    const shelfW = this.traySize * SLOT_SPACING + 0.56;
    const shelfD = 1.18;
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(shelfW, 0.24, shelfD),
      new THREE.MeshStandardMaterial({ color: '#b8824e', roughness: 0.75, flatShading: true })
    );
    shelf.position.set(0, -0.1, this.trayZ);
    shelf.receiveShadow = true;
    shelf.castShadow = true;
    this.trayGroup.add(shelf);

    // Recessed tray slots
    const slotGeo = new THREE.BoxGeometry(0.82, 0.04, 0.82);
    for (let i = 0; i < this.traySize; i++) {
      const { x, z } = this.slotToWorld(i);
      const mat = new THREE.MeshStandardMaterial({ color: '#efe2cf', roughness: 0.85 });
      this.slotHighlightMats.push(mat);
      const slot = new THREE.Mesh(slotGeo, mat);
      slot.position.set(x, 0.03, z);
      slot.receiveShadow = true;
      this.trayGroup.add(slot);
    }
  }

  private buildInitialCratesAndChutes(state: GameState): void {
    for (const crate of state.crates.values()) {
      this.spawnCrateVisual(crate);
    }

    for (const chute of state.chutes) {
      const { x, z } = this.gridToWorld(chute.row, chute.col);
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      group.rotation.y = dirToYaw(chute.dir);

      const hoodMat = new THREE.MeshStandardMaterial({
        color: '#4c5b6e',
        roughness: 0.65,
        flatShading: true,
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: '#d99a5b',
        roughness: 0.7,
        flatShading: true,
      });

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.66, 0.84), hoodMat);
      body.position.y = 0.33;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.09, 0.88), trimMat);
      roof.position.y = 0.68;
      roof.castShadow = true;
      group.add(roof);

      // Dark dispensing mouth facing -Z
      const mouth = new THREE.Mesh(
        new THREE.BoxGeometry(0.64, 0.42, 0.08),
        new THREE.MeshBasicMaterial({ color: '#1d242e' })
      );
      mouth.position.set(0, 0.25, -0.41);
      group.add(mouth);

      // Top badge showing next fruit & queue count (keep world-aligned facing camera!)
      const nextFruit = chute.queue.length > 0 ? chute.queue[0].fruit : null;
      const badgeMat = new THREE.MeshBasicMaterial({
        map: this.assets.getChuteBadgeTexture(nextFruit, chute.queue.length),
      });
      const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.68), badgeMat);
      badge.position.set(0, 0.74, 0);
      badge.rotation.x = -Math.PI / 2;
      // Counter-rotate around local Z so badge text stays upright regardless of chute dir
      badge.rotation.z = -dirToYaw(chute.dir);
      group.add(badge);

      this.cratesGroup.add(group);
      this.chuteVisuals.set(chute.index, { index: chute.index, group, badgeMat });
    }
  }

  private spawnCrateVisual(crate: RuntimeCrate, fromChute?: GridPos): CrateVisual {
    const meta = FRUIT_META[crate.fruit];
    const group = new THREE.Group();
    const target = this.gridToWorld(crate.row, crate.col);

    const palletGroup = new THREE.Group();
    palletGroup.rotation.y = dirToYaw(crate.dir);
    group.add(palletGroup);

    const woodMat = new THREE.MeshStandardMaterial({
      color: '#d8b282',
      roughness: 0.78,
      flatShading: true,
    });
    const palletBase = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.13, 0.84), woodMat);
    palletBase.position.y = 0.065;
    palletBase.castShadow = true;
    palletBase.receiveShadow = true;
    palletGroup.add(palletBase);

    const padMat = new THREE.MeshStandardMaterial({
      map: this.assets.getPalletPadTexture(crate.fruit),
      roughness: 0.65,
      transparent: true,
      opacity: 1,
    });
    const padMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), padMat);
    padMesh.position.y = 0.134;
    padMesh.rotation.x = -Math.PI / 2;
    padMesh.receiveShadow = true;
    palletGroup.add(padMesh);

    // 3D front chevron wedge pointing toward -Z in local pallet space
    const wedgeMat = new THREE.MeshStandardMaterial({
      color: meta.accentHex,
      roughness: 0.45,
      flatShading: true,
      transparent: true,
      opacity: 1,
    });
    const wedgeGeo = new THREE.ConeGeometry(0.11, 0.18, 4);
    wedgeGeo.rotateY(Math.PI / 4);
    const wedge = new THREE.Mesh(wedgeGeo, wedgeMat);
    wedge.rotation.x = -Math.PI / 2;
    wedge.position.set(0, 0.16, -0.37);
    wedge.castShadow = true;
    palletGroup.add(wedge);

    const fruitMesh = this.assets.cloneFruit(crate.fruit);
    fruitMesh.position.y = CRATE_FRUIT_Y;
    group.add(fruitMesh);

    const visual: CrateVisual = {
      id: crate.id,
      fruit: crate.fruit,
      dir: crate.dir,
      row: crate.row,
      col: crate.col,
      group,
      palletGroup,
      padMesh,
      padMat,
      wedgeMat,
      fruitMesh,
      unblocked: false,
    };

    if (fromChute) {
      const fromPos = this.gridToWorld(fromChute.row, fromChute.col);
      group.position.set(fromPos.x, 0, fromPos.z);
      group.scale.setScalar(0.7);
      visual.spawnAnim = {
        fromX: fromPos.x,
        fromZ: fromPos.z,
        toX: target.x,
        toZ: target.z,
        elapsed: 0,
        duration: 0.22,
      };
    } else {
      group.position.set(target.x, 0, target.z);
    }

    this.cratesGroup.add(group);
    this.crateVisuals.set(crate.id, visual);
    return visual;
  }

  private refreshUnblockedStates(state: GameState): void {
    for (const [id, visual] of this.crateVisuals.entries()) {
      const unblocked = isCrateUnblocked(state, id);
      visual.unblocked = unblocked;
      visual.wedgeMat.opacity = unblocked ? 1.0 : 0.38;
      visual.padMat.opacity = unblocked ? 1.0 : 0.72;
    }
    this.refreshHoverPreview();
  }

  private updateChuteBadges(state: GameState): void {
    for (const chute of state.chutes) {
      const visual = this.chuteVisuals.get(chute.index);
      if (!visual) continue;
      const nextFruit = chute.queue.length > 0 ? chute.queue[0].fruit : null;
      visual.badgeMat.map = this.assets.getChuteBadgeTexture(nextFruit, chute.queue.length);
      visual.badgeMat.needsUpdate = true;
    }
  }

  private updateTraySlotAlerts(state: GameState): void {
    const count = state.tray.length;
    for (let i = 0; i < this.slotHighlightMats.length; i++) {
      const mat = this.slotHighlightMats[i];
      if (i === this.traySize - 1 && count >= this.traySize - 1) {
        mat.color.set('#fecaca');
      } else if (i === this.traySize - 2 && count >= this.traySize - 2) {
        mat.color.set('#fde68a');
      } else {
        mat.color.set('#efe2cf');
      }
    }
  }

  highlightHint(crateId: number | null): void {
    this.hintedCrateId = crateId;
    if (crateId === null) {
      this.hintRing.visible = false;
      return;
    }
    const visual = this.crateVisuals.get(crateId);
    if (!visual) {
      this.hintRing.visible = false;
      return;
    }
    this.hintRing.position.x = visual.group.position.x;
    this.hintRing.position.z = visual.group.position.z;
    this.hintRing.visible = true;
  }

  animateBlocked(crateId: number, blockerPos?: GridPos): void {
    const visual = this.crateVisuals.get(crateId);
    if (!visual) return;
    const [dr, dc] = DIR_DELTA[visual.dir];
    const dist = blockerPos
      ? Math.max(0.18, Math.min(0.28, (Math.abs(blockerPos.row - visual.row) + Math.abs(blockerPos.col - visual.col)) * 0.16))
      : 0.22;
    visual.bumpAnim = {
      dx: dc * dist,
      dz: dr * dist,
      elapsed: 0,
      duration: 0.22,
    };
    this.shakeTimer = 0.14;
    this.sound.playBlocked();
  }

  animateMove(result: MoveResult, state: GameState): void {
    if (!result.ok) {
      return;
    }

    this.sound.playTap();
    if (this.hintedCrateId === result.crate.id) {
      this.highlightHint(null);
    }

    const visual = this.crateVisuals.get(result.crate.id);
    if (visual) {
      this.crateVisuals.delete(result.crate.id);

      // Detach fruit mesh into world coordinates before discarding pallet
      const worldPos = new THREE.Vector3();
      visual.fruitMesh.getWorldPosition(worldPos);
      this.cratesGroup.remove(visual.group);

      // Animate pallet sliding slightly out along direction and fading
      const [dr, dc] = DIR_DELTA[visual.dir];
      visual.group.remove(visual.fruitMesh);
      this.fxGroup.add(visual.group);
      this.exitingPallets.push({
        group: visual.group,
        dx: dc * 0.9,
        dz: dr * 0.9,
        elapsed: 0,
        duration: 0.2,
      });

      this.fxGroup.add(visual.fruitMesh);
      visual.fruitMesh.position.copy(worldPos);

      this.activeTrayFruits.set(result.crate.id, {
        id: result.crate.id,
        fruit: result.crate.fruit,
        mesh: visual.fruitMesh,
        slotIndex: result.insertIndex,
        flying: true,
        startPos: worldPos.clone(),
        elapsed: 0,
        duration: 0.25,
      });
    }

    // Spawn any newly dispensed chute crates
    if (result.spawned.length > 0) {
      this.sound.playChute();
      for (const sp of result.spawned) {
        this.spawnCrateVisual(sp.crate, sp.from);
      }
    }

    // If match-3 happened synchronously, pull the 3 matched fruits into an independent packing box!
    if (result.pack) {
      this.startPackingAnimation(result.pack.fruit, result.pack.crateIds, result.pack.slotIndices);
    }

    // Re-sync all remaining active tray fruits to their exact snapshot slot indices
    result.traySnapshot.forEach((item, idx) => {
      const active = this.activeTrayFruits.get(item.id);
      if (active) {
        active.slotIndex = idx;
      }
    });

    this.updateChuteBadges(state);
    this.refreshUnblockedStates(state);
    this.updateTraySlotAlerts(state);
  }

  private startPackingAnimation(
    fruit: FruitType,
    crateIds: [number, number, number],
    slotIndices: [number, number, number]
  ): void {
    const midSlot = (slotIndices[0] + slotIndices[2]) / 2;
    const rawX = this.slotToWorld(midSlot).x;
    const maxX = ((this.traySize - 1) / 2) * SLOT_SPACING - 0.55;
    const boxX = Math.max(-maxX, Math.min(maxX, rawX));
    const anchorPos = new THREE.Vector3(boxX, 0.56, this.trayZ - 0.08);

    const rig = this.assets.createCardboardBox(fruit);
    rig.group.position.copy(anchorPos);
    rig.group.scale.setScalar(0.4);
    this.fxGroup.add(rig.group);

    const offsets = [
      new THREE.Vector3(-0.24, 0.18, 0.03),
      new THREE.Vector3(0.0, 0.22, -0.04),
      new THREE.Vector3(0.24, 0.18, 0.03),
    ];

    const items: PackingBoxAnim['items'] = [];
    crateIds.forEach((id, idx) => {
      const entry = this.activeTrayFruits.get(id);
      if (entry) {
        this.activeTrayFruits.delete(id);
        items.push({
          mesh: entry.mesh,
          startPos: entry.mesh.position.clone(),
          targetOffset: offsets[idx],
        });
      }
    });

    const spriteMat = new THREE.SpriteMaterial({
      map: this.assets.getPackedSpriteTexture(fruit),
      transparent: true,
      opacity: 0,
      depthTest: false,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(1.35, 0.48, 1);
    sprite.position.set(anchorPos.x, anchorPos.y + 0.95, anchorPos.z);
    sprite.renderOrder = 20;
    this.fxGroup.add(sprite);

    this.packingBoxes.push({
      rig,
      fruit,
      items,
      anchorPos,
      elapsed: 0,
      sprite,
      spriteMat,
      burstSpawned: false,
    });
  }

  private spawnPackBurst(origin: THREE.Vector3, fruit: FruitType): void {
    const meta = FRUIT_META[fruit];
    const geo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? meta.accentHex : '#ffffff',
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin).add(new THREE.Vector3(0, 0.45, 0));
      this.fxGroup.add(mesh);
      const angle = (i / 12) * Math.PI * 2;
      const speed = 1.6 + (i % 3) * 0.55;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * speed, 2.2 + (i % 2) * 0.8, Math.sin(angle) * speed),
        elapsed: 0,
        duration: 0.46,
      });
    }
  }

  private fitCamera(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;

    const boardW = this.cols * CELL + 0.85;
    const trayW = this.traySize * SLOT_SPACING + 0.8;
    const totalW = Math.max(boardW, trayW) + 0.6;

    const minZ = this.boardOffsetZ - (this.rows * CELL) / 2 - 0.55;
    const maxZ = this.trayZ + 0.95;
    const zCenter = (minZ + maxZ) / 2;

    this.camBaseLook.set(0, 0.1, zCenter - 0.08);
    this.camera.position.set(0, 14.5, zCenter + 7.2);
    this.camera.lookAt(this.camBaseLook);
    this.camera.updateMatrixWorld(true);

    // Project scene bounding box corners into camera space to guarantee zero clipping
    const corners = [
      new THREE.Vector3(-totalW / 2, 0, minZ),
      new THREE.Vector3(totalW / 2, 0, minZ),
      new THREE.Vector3(-totalW / 2, 1.35, minZ),
      new THREE.Vector3(totalW / 2, 1.35, minZ),
      new THREE.Vector3(-totalW / 2, 0, maxZ),
      new THREE.Vector3(totalW / 2, 0, maxZ),
      new THREE.Vector3(-totalW / 2, 1.45, maxZ),
      new THREE.Vector3(totalW / 2, 1.45, maxZ),
    ];

    let maxAbsX = 1;
    let minY = Infinity;
    let maxY = -Infinity;
    const inv = this.camera.matrixWorldInverse;
    for (const c of corners) {
      c.applyMatrix4(inv);
      maxAbsX = Math.max(maxAbsX, Math.abs(c.x));
      minY = Math.min(minY, c.y);
      maxY = Math.max(maxY, c.y);
    }

    // Extra headroom at top for the floating top HUD bar
    const topHudPad = (maxY - minY) * 0.16;
    const bottomPad = (maxY - minY) * 0.05;
    const reqHeight = maxY - minY + topHudPad + bottomPad;
    const reqWidth = maxAbsX * 2 + 0.4;

    let frustumHeight = reqHeight;
    let frustumWidth = frustumHeight * aspect;
    if (frustumWidth < reqWidth) {
      frustumWidth = reqWidth;
      frustumHeight = frustumWidth / aspect;
    }

    const midY = (maxY + topHudPad + (minY - bottomPad)) / 2;
    this.camera.left = -frustumWidth / 2;
    this.camera.right = frustumWidth / 2;
    this.camera.top = midY + frustumHeight / 2;
    this.camera.bottom = midY - frustumHeight / 2;
    this.camera.updateProjectionMatrix();

    // Update shadow frustum to match scene bounds
    const shadowHalf = Math.max(totalW, maxZ - minZ) * 0.72;
    this.dirLight.shadow.camera.left = -shadowHalf;
    this.dirLight.shadow.camera.right = shadowHalf;
    this.dirLight.shadow.camera.top = shadowHalf;
    this.dirLight.shadow.camera.bottom = -shadowHalf;
    this.dirLight.shadow.camera.updateProjectionMatrix();
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.fitCamera();
  };

  private tick = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    // 1. Update board crates (hover lift, spawn slide, blocked bump)
    for (const visual of this.crateVisuals.values()) {
      let x = this.gridToWorld(visual.row, visual.col).x;
      let z = this.gridToWorld(visual.row, visual.col).z;
      let y = 0;

      if (visual.spawnAnim) {
        visual.spawnAnim.elapsed += dt;
        const t = Math.min(1, visual.spawnAnim.elapsed / visual.spawnAnim.duration);
        const e = easeOutCubic(t);
        x = THREE.MathUtils.lerp(visual.spawnAnim.fromX, visual.spawnAnim.toX, e);
        z = THREE.MathUtils.lerp(visual.spawnAnim.fromZ, visual.spawnAnim.toZ, e);
        visual.group.scale.setScalar(THREE.MathUtils.lerp(0.7, 1.0, e));
        if (t >= 1) visual.spawnAnim = undefined;
      }

      if (visual.bumpAnim) {
        visual.bumpAnim.elapsed += dt;
        const t = Math.min(1, visual.bumpAnim.elapsed / visual.bumpAnim.duration);
        const pulse = Math.sin(t * Math.PI);
        x += visual.bumpAnim.dx * pulse;
        z += visual.bumpAnim.dz * pulse;
        visual.padMat.emissive.setHex(0xef4444);
        visual.padMat.emissiveIntensity = pulse * 0.65;
        if (t >= 1) {
          visual.padMat.emissiveIntensity = 0;
          visual.bumpAnim = undefined;
        }
      }

      const targetLift = visual.unblocked && this.hoveredCrateId === visual.id ? 0.09 : 0;
      y = THREE.MathUtils.lerp(visual.group.position.y, targetLift, Math.min(1, dt * 16));
      visual.group.position.set(x, y, z);
    }

    // 2. Hint ring pulse
    if (this.hintRing.visible && this.hintedCrateId !== null) {
      const s = 1 + Math.sin(now * 0.008) * 0.08;
      this.hintRing.scale.set(s, s, 1);
      this.hintMat.opacity = 0.65 + Math.sin(now * 0.008) * 0.28;
    }

    // 3. Exiting pallets
    for (let i = this.exitingPallets.length - 1; i >= 0; i--) {
      const p = this.exitingPallets[i];
      p.elapsed += dt;
      const t = Math.min(1, p.elapsed / p.duration);
      p.group.position.x += p.dx * dt * 4.2;
      p.group.position.z += p.dz * dt * 4.2;
      p.group.scale.setScalar(Math.max(0.01, 1 - t));
      if (t >= 1) {
        this.fxGroup.remove(p.group);
        this.exitingPallets.splice(i, 1);
      }
    }

    // 4. Active tray fruits (flying in or smoothly shifting horizontally)
    for (const active of this.activeTrayFruits.values()) {
      const slotPos = this.slotToWorld(active.slotIndex);
      if (active.flying) {
        active.elapsed += dt;
        const t = Math.min(1, active.elapsed / active.duration);
        const e = easeOutCubic(t);
        active.mesh.position.x = THREE.MathUtils.lerp(active.startPos.x, slotPos.x, e);
        active.mesh.position.z = THREE.MathUtils.lerp(active.startPos.z, slotPos.z, e);
        const arc = Math.sin(t * Math.PI) * 0.95;
        active.mesh.position.y = THREE.MathUtils.lerp(active.startPos.y, TRAY_FRUIT_Y, e) + arc;
        active.mesh.rotation.y = e * Math.PI * 0.5;
        active.mesh.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.82, e));
        if (t >= 1) {
          active.flying = false;
          active.mesh.rotation.y = 0;
          active.mesh.scale.setScalar(0.82);
        }
      } else {
        const lerpAlpha = Math.min(1, dt * 16);
        active.mesh.position.x = THREE.MathUtils.lerp(active.mesh.position.x, slotPos.x, lerpAlpha);
        active.mesh.position.y = THREE.MathUtils.lerp(active.mesh.position.y, TRAY_FRUIT_Y, lerpAlpha);
        active.mesh.position.z = THREE.MathUtils.lerp(active.mesh.position.z, slotPos.z, lerpAlpha);
      }
    }

    // 5. Packing boxes (3-phase: fly into box -> fold flaps + pop badge -> zip off right)
    for (let i = this.packingBoxes.length - 1; i >= 0; i--) {
      const box = this.packingBoxes[i];
      box.elapsed += dt;
      const e = box.elapsed;

      if (e < 0.24) {
        // Phase 1: pop box open & arc 3 fruits inside
        const t = Math.min(1, e / 0.24);
        const k = easeOutCubic(t);
        box.rig.group.scale.setScalar(THREE.MathUtils.lerp(0.45, 1.0, k));
        box.rig.setFlapProgress(0);
        for (const item of box.items) {
          const target = box.anchorPos.clone().add(item.targetOffset);
          item.mesh.position.x = THREE.MathUtils.lerp(item.startPos.x, target.x, k);
          item.mesh.position.z = THREE.MathUtils.lerp(item.startPos.z, target.z, k);
          item.mesh.position.y = THREE.MathUtils.lerp(item.startPos.y, target.y, k) + Math.sin(t * Math.PI) * 0.65;
          item.mesh.scale.setScalar(THREE.MathUtils.lerp(0.82, 0.56, k));
        }
      } else if (e < 0.46) {
        // Phase 2: fold flaps shut + squash/stretch + burst + PACKED! badge
        if (!box.burstSpawned) {
          box.burstSpawned = true;
          this.sound.playPack();
          this.spawnPackBurst(box.anchorPos, box.fruit);
          for (const item of box.items) {
            this.fxGroup.remove(item.mesh);
          }
          box.items = [];
        }
        const t = Math.min(1, (e - 0.24) / 0.22);
        box.rig.setFlapProgress(easeInOutBack(t));
        const squash = Math.sin(t * Math.PI);
        box.rig.group.scale.set(1 + squash * 0.12, 1 - squash * 0.14, 1 + squash * 0.12);

        box.spriteMat.opacity = Math.min(1, t * 2.2);
        box.sprite.position.y = box.anchorPos.y + 0.95 + easeOutCubic(t) * 0.42;
      } else if (e < 0.78) {
        // Phase 3: slide packed box away to the right
        const t = Math.min(1, (e - 0.46) / 0.32);
        const k = t * t;
        box.rig.setFlapProgress(1);
        box.rig.group.position.x = box.anchorPos.x + k * 6.5;
        box.rig.group.position.y = box.anchorPos.y + k * 0.5;
        box.rig.group.scale.setScalar(Math.max(0.05, 1 - k * 0.55));
        box.spriteMat.opacity = Math.max(0, 1 - t * 1.4);
        box.sprite.position.y = box.anchorPos.y + 1.37 + t * 0.3;
      } else {
        for (const item of box.items) {
          this.fxGroup.remove(item.mesh);
        }
        this.fxGroup.remove(box.rig.group);
        this.fxGroup.remove(box.sprite);
        box.spriteMat.dispose();
        this.packingBoxes.splice(i, 1);
      }
    }

    // 6. Confetti particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.elapsed += dt;
      const t = Math.min(1, p.elapsed / p.duration);
      p.vel.y -= 9.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 8;
      p.mesh.rotation.y += dt * 6;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 1 - t;
      if (t >= 1) {
        this.fxGroup.remove(p.mesh);
        mat.dispose();
        this.particles.splice(i, 1);
      }
    }

    // 7. Subtle camera micro-shake on blocked tap
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const amp = (this.shakeTimer / 0.14) * 0.08;
      this.camera.lookAt(
        this.camBaseLook.x + Math.sin(now * 0.08) * amp,
        this.camBaseLook.y,
        this.camBaseLook.z
      );
    }

    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
