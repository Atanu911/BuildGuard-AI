import * as THREE from 'three';

export interface ArchitecturalTextureSet {
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  sandstoneMap: THREE.CanvasTexture;
  sandstoneBump: THREE.CanvasTexture;
  curtainWallMap: THREE.CanvasTexture;
  curtainWallRoughness: THREE.CanvasTexture;
  plazaMap: THREE.CanvasTexture;
  plazaBump: THREE.CanvasTexture;
  steelMap: THREE.CanvasTexture;
}

let cachedTextures: ArchitecturalTextureSet | null = null;

function createSeededRandom(seedInit: number) {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeConcreteTextures() {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const rand = createSeededRandom(1024);

  cctx.fillStyle = '#9aa3ad';
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Formwork panel subtle variations
  const cols = 4;
  const rows = 4;
  const pw = size / cols;
  const ph = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = Math.floor(142 + (rand() - 0.5) * 18);
      cctx.fillStyle = `rgb(${shade}, ${shade + 5}, ${shade + 11})`;
      cctx.fillRect(c * pw + 1, r * ph + 1, pw - 2, ph - 2);

      // Subtle formwork seam lines
      cctx.strokeStyle = 'rgba(55, 65, 81, 0.35)';
      cctx.lineWidth = 2;
      cctx.strokeRect(c * pw, r * ph, pw, ph);

      bctx.strokeStyle = '#555555';
      bctx.lineWidth = 2;
      bctx.strokeRect(c * pw, r * ph, pw, ph);

      // Tie-rod dimples on panel corners
      const offsets = [
        [18, 18],
        [pw - 18, 18],
        [18, ph - 18],
        [pw - 18, ph - 18],
      ];
      for (const [ox, oy] of offsets) {
        cctx.fillStyle = 'rgba(45, 55, 72, 0.55)';
        cctx.beginPath();
        cctx.arc(c * pw + ox, r * ph + oy, 3, 0, Math.PI * 2);
        cctx.fill();

        bctx.fillStyle = '#383838';
        bctx.beginPath();
        bctx.arc(c * pw + ox, r * ph + oy, 3.5, 0, Math.PI * 2);
        bctx.fill();
      }
    }
  }

  // Fine mineral grain
  for (let i = 0; i < 4500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)';
    cctx.fillStyle = v;
    cctx.fillRect(x, y, 2, 2);

    const bv = Math.floor(110 + rand() * 45);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  return {
    concreteMap: finalizeTexture(colorCanvas, 2, 2, true),
    concreteBump: finalizeTexture(bumpCanvas, 2, 2, false),
  };
}

function makeSandstoneTextures() {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const rand = createSeededRandom(3089);

  cctx.fillStyle = '#d8cbb5';
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const bh = size / rows;
  const bw = size / cols;

  for (let r = 0; r < rows; r++) {
    const stagger = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * bw + stagger;
      const by = r * bh;
      const warmShift = Math.floor((rand() - 0.5) * 18);
      const cr = 218 + warmShift;
      const cg = 201 + warmShift;
      const cb = 175 + warmShift;
      cctx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
      cctx.fillRect(bx + 1.5, by + 1.5, bw - 3, bh - 3);

      // Subtle travertine horizontal veining
      cctx.fillStyle = `rgba(170, 145, 112, 0.14)`;
      cctx.fillRect(bx + 3, by + bh * 0.4, bw - 6, 3);

      // Ashlar mortar joints
      cctx.strokeStyle = 'rgba(120, 102, 82, 0.45)';
      cctx.lineWidth = 2;
      cctx.strokeRect(bx, by, bw, bh);

      const bv = Math.floor(132 + (rand() - 0.5) * 20);
      bctx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      bctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
      bctx.strokeStyle = '#484848';
      bctx.lineWidth = 2;
      bctx.strokeRect(bx, by, bw, bh);
    }
  }

  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    cctx.fillStyle = rand() > 0.5 ? 'rgba(255,248,235,0.08)' : 'rgba(92,74,52,0.06)';
    cctx.fillRect(x, y, 2, 1.5);
  }

  return {
    sandstoneMap: finalizeTexture(colorCanvas, 2, 2, true),
    sandstoneBump: finalizeTexture(bumpCanvas, 2, 2, false),
  };
}

function makeCurtainWallTextures() {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const rand = createSeededRandom(5512);

  // Dark anodized aluminum frame backdrop
  cctx.fillStyle = '#162436';
  cctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#b0b0b0';
  rctx.fillRect(0, 0, size, size);

  const bays = 4;
  const floors = 2;
  const paneW = size / bays;
  const paneH = size / floors;

  for (let f = 0; f < floors; f++) {
    for (let b = 0; b < bays; b++) {
      const x = b * paneW;
      const y = f * paneH;

      // Spandrel band at bottom of each floor bay
      const spandrelH = paneH * 0.22;
      cctx.fillStyle = '#1f3046';
      cctx.fillRect(x + 5, y + paneH - spandrelH, paneW - 10, spandrelH - 4);
      rctx.fillStyle = '#757575';
      rctx.fillRect(x + 5, y + paneH - spandrelH, paneW - 10, spandrelH - 4);

      // Architectural glass pane gradient (sky reflection + subtle interior floor depth)
      const grad = cctx.createLinearGradient(x, y, x + paneW, y + paneH - spandrelH);
      const litRoom = rand() > 0.45;
      if (litRoom) {
        grad.addColorStop(0, '#1e4e72');
        grad.addColorStop(0.55, '#2b6b94');
        grad.addColorStop(1, '#36586e');
      } else {
        grad.addColorStop(0, '#12314a');
        grad.addColorStop(0.6, '#1b476b');
        grad.addColorStop(1, '#0f273c');
      }
      cctx.fillStyle = grad;
      cctx.fillRect(x + 5, y + 5, paneW - 10, paneH - spandrelH - 8);

      // Subtle warm interior ceiling light strip inside select office/hotel bays
      if (litRoom) {
        cctx.fillStyle = 'rgba(253, 230, 168, 0.22)';
        cctx.fillRect(x + 12, y + 18, paneW - 24, 12);
      }

      // Specular glass roughness (smooth glass = dark in roughness map)
      rctx.fillStyle = '#1f1f1f';
      rctx.fillRect(x + 5, y + 5, paneW - 10, paneH - spandrelH - 8);

      // Crisp metallic mullion highlights
      cctx.strokeStyle = '#64748b';
      cctx.lineWidth = 3;
      cctx.strokeRect(x + 3, y + 3, paneW - 6, paneH - 6);
    }
  }

  return {
    curtainWallMap: finalizeTexture(colorCanvas, 2, 1, true),
    curtainWallRoughness: finalizeTexture(roughCanvas, 2, 1, false),
  };
}

function makePlazaTextures() {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const rand = createSeededRandom(8841);

  cctx.fillStyle = '#1e293b';
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#7a7a7a';
  bctx.fillRect(0, 0, size, size);

  const tiles = 16;
  const tw = size / tiles;
  for (let r = 0; r < tiles; r++) {
    for (let c = 0; c < tiles; c++) {
      const v = Math.floor(42 + (rand() - 0.5) * 10);
      cctx.fillStyle = `rgb(${v}, ${v + 9}, ${v + 20})`;
      cctx.fillRect(c * tw + 1, r * tw + 1, tw - 2, tw - 2);

      const bv = Math.floor(128 + (rand() - 0.5) * 20);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(c * tw + 1, r * tw + 1, tw - 2, tw - 2);
    }
  }

  return {
    plazaMap: finalizeTexture(colorCanvas, 4, 4, true),
    plazaBump: finalizeTexture(bumpCanvas, 4, 4, false),
  };
}

function makeSteelTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = createSeededRandom(9931);

  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const v = Math.floor(92 + (rand() - 0.5) * 24);
    ctx.fillStyle = `rgb(${v}, ${v + 10}, ${v + 22})`;
    ctx.fillRect(0, y, size, 2);
  }

  return finalizeTexture(canvas, 1, 1, true);
}

export function getArchitecturalTextures(): ArchitecturalTextureSet {
  if (cachedTextures) return cachedTextures;
  const { concreteMap, concreteBump } = makeConcreteTextures();
  const { sandstoneMap, sandstoneBump } = makeSandstoneTextures();
  const { curtainWallMap, curtainWallRoughness } = makeCurtainWallTextures();
  const { plazaMap, plazaBump } = makePlazaTextures();
  const steelMap = makeSteelTexture();

  cachedTextures = {
    concreteMap,
    concreteBump,
    sandstoneMap,
    sandstoneBump,
    curtainWallMap,
    curtainWallRoughness,
    plazaMap,
    plazaBump,
    steelMap,
  };
  return cachedTextures;
}
