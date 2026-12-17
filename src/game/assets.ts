import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FRUIT_META, FRUIT_TYPES, FruitType } from './types';

export interface CardboardBoxRig {
  group: THREE.Group;
  body: THREE.Group;
  flaps: {
    front: THREE.Group;
    back: THREE.Group;
    left: THREE.Group;
    right: THREE.Group;
  };
  setFlapProgress: (progress: number) => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawFruitVectorIcon(
  ctx: CanvasRenderingContext2D,
  fruit: FruitType,
  cx: number,
  cy: number,
  r: number
): void {
  ctx.save();
  ctx.translate(cx, cy);

  switch (fruit) {
    case 'strawberry': {
      // Berry body
      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.moveTo(0, r * 0.85);
      ctx.bezierCurveTo(r * 0.88, r * 0.3, r * 0.82, -r * 0.55, 0, -r * 0.5);
      ctx.bezierCurveTo(-r * 0.82, -r * 0.55, -r * 0.88, r * 0.3, 0, r * 0.85);
      ctx.fill();
      // Leaf crown
      ctx.fillStyle = '#2d9d4e';
      ctx.beginPath();
      ctx.moveTo(-r * 0.52, -r * 0.42);
      ctx.lineTo(-r * 0.22, -r * 0.78);
      ctx.lineTo(0, -r * 0.52);
      ctx.lineTo(r * 0.22, -r * 0.78);
      ctx.lineTo(r * 0.52, -r * 0.42);
      ctx.lineTo(0, -r * 0.28);
      ctx.closePath();
      ctx.fill();
      // Seeds
      ctx.fillStyle = '#ffe58f';
      const seeds: [number, number][] = [
        [-0.28, -0.1],
        [0.28, -0.1],
        [0, 0.12],
        [-0.22, 0.32],
        [0.22, 0.32],
        [0, 0.56],
      ];
      for (const [sx, sy] of seeds) {
        ctx.beginPath();
        ctx.arc(sx * r, sy * r, r * 0.065, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'banana': {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, r * 0.25);
      ctx.quadraticCurveTo(-r * 0.05, r * 0.92, r * 0.72, -r * 0.35);
      ctx.quadraticCurveTo(r * 0.35, r * 0.38, -r * 0.72, r * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = Math.max(2, r * 0.08);
      ctx.stroke();
      // Stem tip
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(r * 0.72, -r * 0.36, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'grapes': {
      const berries: [number, number][] = [
        [-0.3, -0.22],
        [0, -0.22],
        [0.3, -0.22],
        [-0.22, 0.06],
        [0.08, 0.06],
        [0.34, 0.06],
        [-0.08, 0.34],
        [0.2, 0.34],
        [0.05, 0.6],
      ];
      // Stem & leaf
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = Math.max(2, r * 0.11);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.35);
      ctx.lineTo(0, -r * 0.75);
      ctx.stroke();
      ctx.fillStyle = '#4d9b48';
      ctx.beginPath();
      ctx.ellipse(r * 0.28, -r * 0.56, r * 0.26, r * 0.14, -0.35, 0, Math.PI * 2);
      ctx.fill();
      for (const [bx, by] of berries) {
        ctx.fillStyle = '#7c3aed';
        ctx.beginPath();
        ctx.arc(bx * r, by * r, r * 0.21, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath();
        ctx.arc((bx - 0.06) * r, (by - 0.06) * r, r * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'avocado': {
      // Outer skin
      ctx.fillStyle = '#2d6a31';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.06, r * 0.58, r * 0.76, 0, 0, Math.PI * 2);
      ctx.fill();
      // Flesh
      ctx.fillStyle = '#d9f2a8';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.08, r * 0.44, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      // Pit
      ctx.fillStyle = '#7c4a26';
      ctx.beginPath();
      ctx.arc(0, r * 0.24, r * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(-r * 0.08, r * 0.16, r * 0.08, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'orange': {
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(0, r * 0.08, r * 0.66, 0, Math.PI * 2);
      ctx.fill();
      // Highlight
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(-r * 0.22, -r * 0.14, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      // Leaf
      ctx.fillStyle = '#2d9d4e';
      ctx.beginPath();
      ctx.ellipse(r * 0.22, -r * 0.62, r * 0.28, r * 0.13, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.54);
      ctx.lineTo(0, -r * 0.78);
      ctx.stroke();
      break;
    }

    case 'peach': {
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(-r * 0.14, r * 0.08, r * 0.54, 0, Math.PI * 2);
      ctx.arc(r * 0.14, r * 0.08, r * 0.54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde0c2';
      ctx.beginPath();
      ctx.arc(r * 0.18, r * 0.04, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3b9a52';
      ctx.beginPath();
      ctx.ellipse(r * 0.22, -r * 0.56, r * 0.28, r * 0.13, -0.35, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'pineapple': {
      // Crown leaves
      ctx.fillStyle = '#2d9d4e';
      ctx.beginPath();
      ctx.moveTo(-r * 0.38, -r * 0.28);
      ctx.lineTo(-r * 0.22, -r * 0.82);
      ctx.lineTo(0, -r * 0.52);
      ctx.lineTo(r * 0.22, -r * 0.82);
      ctx.lineTo(r * 0.38, -r * 0.28);
      ctx.closePath();
      ctx.fill();
      // Body
      ctx.fillStyle = '#eab308';
      drawRoundedRect(ctx, -r * 0.42, -r * 0.32, r * 0.84, r * 1.08, r * 0.3);
      ctx.fill();
      // Crosshatch
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = Math.max(1.5, r * 0.06);
      ctx.beginPath();
      ctx.moveTo(-r * 0.26, -r * 0.08);
      ctx.lineTo(r * 0.26, r * 0.42);
      ctx.moveTo(r * 0.26, -r * 0.08);
      ctx.lineTo(-r * 0.26, r * 0.42);
      ctx.stroke();
      break;
    }

    case 'apple': {
      // Bright lime-green apple body with subtle top/bottom dimple
      ctx.fillStyle = '#82c91e';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.36);
      ctx.bezierCurveTo(r * 0.45, -r * 0.62, r * 0.78, -r * 0.22, r * 0.64, r * 0.3);
      ctx.bezierCurveTo(r * 0.52, r * 0.72, r * 0.18, r * 0.78, 0, r * 0.62);
      ctx.bezierCurveTo(-r * 0.18, r * 0.78, -r * 0.52, r * 0.72, -r * 0.64, r * 0.3);
      ctx.bezierCurveTo(-r * 0.78, -r * 0.22, -r * 0.45, -r * 0.62, 0, -r * 0.36);
      ctx.closePath();
      ctx.fill();
      // Highlight
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.28, -r * 0.04, r * 0.12, r * 0.24, -0.35, 0, Math.PI * 2);
      ctx.fill();
      // Brown stem
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = Math.max(2, r * 0.1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.38);
      ctx.lineTo(0, -r * 0.76);
      ctx.stroke();
      // Dark-green leaf
      ctx.fillStyle = '#2f9e44';
      ctx.beginPath();
      ctx.ellipse(r * 0.32, -r * 0.6, r * 0.26, r * 0.13, -0.35, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

const FRUIT_TARGET_MAX_DIM: Partial<Record<FruitType, number>> = {
  grapes: 0.78,
  pineapple: 1.058,
  apple: 0.74,
};

export class AssetManager {
  private loader = new GLTFLoader();
  private fruitPrototypes = new Map<FruitType, THREE.Group>();
  private cratePrototype: THREE.Group | null = null;
  private palletTextures = new Map<FruitType, THREE.CanvasTexture>();
  private boxLabelTextures = new Map<FruitType, THREE.CanvasTexture>();
  private packedSpriteTextures = new Map<FruitType, THREE.CanvasTexture>();
  private chuteBadgeCache = new Map<string, THREE.CanvasTexture>();
  private mysteryFaceTexture: THREE.CanvasTexture | null = null;
  private loaded = false;

  async loadAll(): Promise<void> {
    if (this.loaded) return;
    const base = import.meta.env.BASE_URL;

    const fruitTasks = FRUIT_TYPES.map(async (fruit) => {
      try {
        const gltf = await this.loader.loadAsync(`${base}models/${fruit}.glb`);
        if (fruit === 'apple') {
          this.recolorAppleToLime(gltf.scene);
        }
        const targetDim = FRUIT_TARGET_MAX_DIM[fruit] ?? 0.58;
        this.fruitPrototypes.set(fruit, this.normalizeGroup(gltf.scene, targetDim));
      } catch (err) {
        console.warn(`GLB load fallback for ${fruit}:`, err);
        this.fruitPrototypes.set(fruit, this.createProceduralFruit(fruit));
      }
    });

    const crateTask = (async () => {
      try {
        const gltf = await this.loader.loadAsync(`${base}models/wooden-crate.glb`);
        this.cratePrototype = this.normalizeGroup(gltf.scene, 0.84);
      } catch (err) {
        console.warn('GLB load fallback for wooden-crate:', err);
        this.cratePrototype = this.createProceduralWoodenCrate();
      }
    })();

    await Promise.allSettled([...fruitTasks, crateTask]);
    this.loaded = true;
  }

  private recolorAppleToLime(root: THREE.Object3D): void {
    const lime = new THREE.Color('#8ce01d');
    root.traverse((child) => {
      if (!(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;
      const colorAttr = mesh.geometry.getAttribute('color');
      if (!colorAttr) return;
      let maxRed = 0;
      for (let i = 0; i < colorAttr.count; i++) {
        const r = colorAttr.getX(i);
        const g = colorAttr.getY(i);
        const b = colorAttr.getZ(i);
        if (r > 0.25 && r > g * 2.0 && r > b * 2.0 && r > maxRed) {
          maxRed = r;
        }
      }
      if (maxRed <= 0) return;
      for (let i = 0; i < colorAttr.count; i++) {
        const r = colorAttr.getX(i);
        const g = colorAttr.getY(i);
        const b = colorAttr.getZ(i);
        if (r > 0.25 && r > g * 2.0 && r > b * 2.0) {
          const shade = THREE.MathUtils.clamp(r / maxRed, 0.72, 1.08);
          colorAttr.setXYZ(i, lime.r * shade, lime.g * shade, lime.b * shade);
        }
      }
      colorAttr.needsUpdate = true;
    });
  }

  private normalizeGroup(root: THREE.Object3D, targetMaxDim: number): THREE.Group {
    const wrapper = new THREE.Group();
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scale = targetMaxDim / maxDim;

    root.scale.multiplyScalar(scale);
    root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

    root.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    wrapper.add(root);
    return wrapper;
  }

  private createProceduralFruit(fruit: FruitType): THREE.Group {
    const meta = FRUIT_META[fruit];
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: meta.accentHex,
      roughness: 0.55,
      flatShading: true,
    });
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.27, 1), mat);
    mesh.position.y = 0.27;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    const leaf = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.14, 5),
      new THREE.MeshStandardMaterial({ color: '#2f9e44', flatShading: true })
    );
    leaf.position.y = 0.54;
    leaf.castShadow = true;
    group.add(leaf);
    return group;
  }

  private createProceduralWoodenCrate(): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: '#a47148',
      roughness: 0.85,
      flatShading: true,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.65, 0.82), mat);
    box.position.y = 0.325;
    box.castShadow = true;
    box.receiveShadow = true;
    group.add(box);
    return group;
  }

  cloneFruit(fruit: FruitType): THREE.Group {
    const proto = this.fruitPrototypes.get(fruit) ?? this.createProceduralFruit(fruit);
    return proto.clone(true);
  }

  cloneWoodenCrate(): THREE.Group {
    const proto = this.cratePrototype ?? this.createProceduralWoodenCrate();
    return proto.clone(true);
  }

  /**
   * Clean rounded sorting-tray pad texture without directional arrows.
   */
  getPalletPadTexture(fruit: FruitType): THREE.CanvasTexture {
    const cached = this.palletTextures.get(fruit);
    if (cached) return cached;

    const meta = FRUIT_META[fruit];
    const [canvas, ctx] = makeCanvas(256, 256);

    // Base soft pad
    ctx.fillStyle = meta.padHex;
    ctx.fillRect(0, 0, 256, 256);

    // Inner bordered frame
    ctx.strokeStyle = meta.accentHex;
    ctx.lineWidth = 14;
    drawRoundedRect(ctx, 14, 14, 228, 228, 28);
    ctx.stroke();

    // Subtle soft inner pad
    ctx.fillStyle = 'rgba(255,255,255,0.44)';
    drawRoundedRect(ctx, 28, 28, 200, 200, 22);
    ctx.fill();

    // Soft circular seat in the center where the fruit sits
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(128, 128, 70, 0, Math.PI * 2);
    ctx.fill();

    const tex = toTexture(canvas);
    this.palletTextures.set(fruit, tex);
    return tex;
  }

  getBoxLabelTexture(fruit: FruitType): THREE.CanvasTexture {
    const cached = this.boxLabelTextures.get(fruit);
    if (cached) return cached;

    const meta = FRUIT_META[fruit];
    const [canvas, ctx] = makeCanvas(512, 320);

    // Cream shipping sticker
    ctx.fillStyle = '#fffaf0';
    drawRoundedRect(ctx, 8, 8, 496, 304, 24);
    ctx.fill();
    ctx.strokeStyle = '#d4b48c';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Accent header strip
    ctx.fillStyle = meta.accentHex;
    drawRoundedRect(ctx, 20, 20, 472, 68, 16);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('FRESH PACK', 40, 55);

    ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('3 PCS', 470, 55);

    // Fruit icon badge on left
    ctx.fillStyle = meta.padHex;
    ctx.beginPath();
    ctx.arc(118, 194, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = meta.accentHex;
    ctx.lineWidth = 5;
    ctx.stroke();

    drawFruitVectorIcon(ctx, fruit, 118, 194, 54);

    // Fruit name + barcode on right
    ctx.fillStyle = meta.darkHex;
    ctx.font = '900 44px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.shortLabel, 214, 152);

    ctx.fillStyle = '#7c6550';
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    ctx.fillText('GRADE A · READY TO SHIP', 214, 194);

    // Barcode stripes
    const bars = [4, 2, 6, 3, 2, 5, 4, 2, 3, 6, 2, 4, 3, 5, 2, 4, 3, 2, 6, 3];
    let bx = 216;
    ctx.fillStyle = '#3b2e22';
    for (let i = 0; i < bars.length; i++) {
      if (i % 2 === 0) {
        ctx.fillRect(bx, 224, bars[i] * 2.3, 44);
      }
      bx += bars[i] * 2.9;
    }

    const tex = toTexture(canvas);
    this.boxLabelTextures.set(fruit, tex);
    return tex;
  }

  getChuteBadgeTexture(nextFruit: FruitType | null, count: number): THREE.CanvasTexture {
    const key = `${nextFruit ?? 'none'}:${count}`;
    const cached = this.chuteBadgeCache.get(key);
    if (cached) return cached;

    const [canvas, ctx] = makeCanvas(256, 256);
    const isEmpty = count <= 0 || nextFruit === null;
    const meta = nextFruit ? FRUIT_META[nextFruit] : null;

    ctx.fillStyle = isEmpty ? '#e7dfd3' : '#fffaf0';
    drawRoundedRect(ctx, 12, 12, 232, 232, 42);
    ctx.fill();
    ctx.strokeStyle = isEmpty ? '#a89a87' : meta!.accentHex;
    ctx.lineWidth = 12;
    ctx.stroke();

    if (isEmpty) {
      ctx.fillStyle = '#7c6f60';
      ctx.font = '800 40px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('EMPTY', 128, 128);
    } else {
      drawFruitVectorIcon(ctx, nextFruit!, 128, 96, 62);
      // Counter pill at bottom
      ctx.fillStyle = meta!.accentHex;
      drawRoundedRect(ctx, 56, 166, 144, 56, 28);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 34px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`x${count}`, 128, 195);
    }

    const tex = toTexture(canvas);
    this.chuteBadgeCache.set(key, tex);
    return tex;
  }

  getPackedSpriteTexture(fruit: FruitType): THREE.CanvasTexture {
    const cached = this.packedSpriteTextures.get(fruit);
    if (cached) return cached;

    const meta = FRUIT_META[fruit];
    const [canvas, ctx] = makeCanvas(320, 112);

    ctx.fillStyle = meta.accentHex;
    drawRoundedRect(ctx, 10, 12, 300, 88, 44);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 42px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PACKED!', 160, 58);

    const tex = toTexture(canvas);
    this.packedSpriteTextures.set(fruit, tex);
    return tex;
  }

  getMysteryFaceTexture(): THREE.CanvasTexture {
    if (this.mysteryFaceTexture) return this.mysteryFaceTexture;

    const [canvas, ctx] = makeCanvas(256, 256);

    // Warm sealed wooden crate base
    ctx.fillStyle = '#c07d3e';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle horizontal plank lines
    ctx.strokeStyle = 'rgba(92, 51, 18, 0.28)';
    ctx.lineWidth = 4;
    for (const py of [76, 128, 180]) {
      ctx.beginPath();
      ctx.moveTo(22, py);
      ctx.lineTo(234, py);
      ctx.stroke();
    }

    // Outer raised wooden frame
    ctx.strokeStyle = '#8a5223';
    ctx.lineWidth = 22;
    drawRoundedRect(ctx, 11, 11, 234, 234, 22);
    ctx.stroke();

    // Inner bevel highlight
    ctx.strokeStyle = 'rgba(255, 228, 192, 0.36)';
    ctx.lineWidth = 5;
    drawRoundedRect(ctx, 24, 24, 208, 208, 14);
    ctx.stroke();

    // 4 corner nails
    ctx.fillStyle = '#5c3718';
    for (const [nx, ny] of [
      [26, 26],
      [230, 26],
      [26, 230],
      [230, 230],
    ]) {
      ctx.beginPath();
      ctx.arc(nx, ny, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bold cream-white "?" centered with drop shadow
    ctx.font = '900 144px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(66, 36, 12, 0.45)';
    ctx.fillText('?', 132, 138);
    ctx.fillStyle = '#fff9ee';
    ctx.fillText('?', 128, 132);

    const tex = toTexture(canvas);
    this.mysteryFaceTexture = tex;
    return tex;
  }

  createMysteryCover(): THREE.Mesh {
    const mat = new THREE.MeshStandardMaterial({
      map: this.getMysteryFaceTexture(),
      roughness: 0.78,
      flatShading: true,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.72, 0.84), mat);
    mesh.position.y = 0.36;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  createCardboardBox(fruit: FruitType): CardboardBoxRig {
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);

    const W = 1.12;
    const H = 0.72;
    const D = 0.86;
    const t = 0.04;

    const outerMat = new THREE.MeshStandardMaterial({
      color: '#d49d64',
      roughness: 0.82,
      flatShading: true,
    });
    const innerMat = new THREE.MeshStandardMaterial({
      color: '#b07b45',
      roughness: 0.9,
      flatShading: true,
    });

    // Bottom
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(W, t, D), innerMat);
    bottom.position.y = t / 2;
    bottom.castShadow = true;
    bottom.receiveShadow = true;
    body.add(bottom);

    // Front & back walls
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(W, H, t), outerMat);
    frontWall.position.set(0, H / 2, D / 2 - t / 2);
    frontWall.castShadow = true;
    frontWall.receiveShadow = true;
    body.add(frontWall);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(W, H, t), outerMat);
    backWall.position.set(0, H / 2, -D / 2 + t / 2);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    body.add(backWall);

    // Left & right walls
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(t, H, D - t * 2), outerMat);
    leftWall.position.set(-W / 2 + t / 2, H / 2, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    body.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(t, H, D - t * 2), outerMat);
    rightWall.position.set(W / 2 - t / 2, H / 2, 0);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    body.add(rightWall);

    // Front fruit label sticker
    const labelTex = this.getBoxLabelTexture(fruit);
    const stickerMat = new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.6,
    });
    const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.54), stickerMat);
    sticker.position.set(0, H * 0.49, D / 2 + 0.005);
    body.add(sticker);

    // Hinged top flaps
    const flapThick = 0.03;
    const frontFlapPivot = new THREE.Group();
    frontFlapPivot.position.set(0, H, D / 2 - t / 2);
    const frontFlapMesh = new THREE.Mesh(
      new THREE.BoxGeometry(W - 0.02, flapThick, D * 0.49),
      outerMat
    );
    frontFlapMesh.position.set(0, flapThick / 2, -(D * 0.49) / 2);
    frontFlapMesh.castShadow = true;
    frontFlapPivot.add(frontFlapMesh);
    body.add(frontFlapPivot);

    const backFlapPivot = new THREE.Group();
    backFlapPivot.position.set(0, H, -D / 2 + t / 2);
    const backFlapMesh = new THREE.Mesh(
      new THREE.BoxGeometry(W - 0.02, flapThick, D * 0.49),
      outerMat
    );
    backFlapMesh.position.set(0, flapThick / 2, (D * 0.49) / 2);
    backFlapMesh.castShadow = true;
    backFlapPivot.add(backFlapMesh);
    body.add(backFlapPivot);

    const leftFlapPivot = new THREE.Group();
    leftFlapPivot.position.set(-W / 2 + t / 2, H - 0.012, 0);
    const leftFlapMesh = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.46, flapThick, D - t * 2.2),
      innerMat
    );
    leftFlapMesh.position.set((W * 0.46) / 2, flapThick / 2, 0);
    leftFlapMesh.castShadow = true;
    leftFlapPivot.add(leftFlapMesh);
    body.add(leftFlapPivot);

    const rightFlapPivot = new THREE.Group();
    rightFlapPivot.position.set(W / 2 - t / 2, H - 0.012, 0);
    const rightFlapMesh = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.46, flapThick, D - t * 2.2),
      innerMat
    );
    rightFlapMesh.position.set(-(W * 0.46) / 2, flapThick / 2, 0);
    rightFlapMesh.castShadow = true;
    rightFlapPivot.add(rightFlapMesh);
    body.add(rightFlapPivot);

    const setFlapProgress = (progress: number) => {
      const p = Math.max(0, Math.min(1, progress));
      // 0 = wide open outward; 1 = closed flat inward
      const sideOpen = 2.05;
      const fbOpen = 2.15;
      // Close left/right slightly before front/back
      const sideP = Math.min(1, p * 1.25);
      const fbP = Math.max(0, (p - 0.15) / 0.85);

      leftFlapPivot.rotation.z = sideOpen * (1 - sideP);
      rightFlapPivot.rotation.z = -sideOpen * (1 - sideP);
      frontFlapPivot.rotation.x = fbOpen * (1 - fbP);
      backFlapPivot.rotation.x = -fbOpen * (1 - fbP);
    };

    setFlapProgress(0);

    return {
      group,
      body,
      flaps: {
        front: frontFlapPivot,
        back: backFlapPivot,
        left: leftFlapPivot,
        right: rightFlapPivot,
      },
      setFlapProgress,
    };
  }
}
