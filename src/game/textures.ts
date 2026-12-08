import * as THREE from 'three';

export interface ArenaTextureSet {
  courtColor: THREE.CanvasTexture;
  courtBump: THREE.CanvasTexture;
  sandstoneColor: THREE.CanvasTexture;
  sandstoneBump: THREE.CanvasTexture;
  metalTrimColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  setAnisotropy: (anisotropy: number) => void;
  dispose: () => void;
}

/**
 * Memory-efficient 256x256 procedural PBR textures (4x less VRAM & bandwidth on low-end laptops)
 * while staying razor-sharp across the arena court and canyon sandstone walls.
 */
export function createArenaTextures(initialAnisotropy: number): ArenaTextureSet {
  const courtColor = makeCourtColorTexture(initialAnisotropy);
  const courtBump = makeGrainBumpTexture(initialAnisotropy, 17, 17);
  const sandstoneColor = makeSandstoneTexture(initialAnisotropy);
  const sandstoneBump = makeSandstoneBumpTexture(initialAnisotropy);
  const metalTrimColor = makeMetalTrimTexture(initialAnisotropy);
  const contactShadow = makeContactShadowTexture();

  return {
    courtColor,
    courtBump,
    sandstoneColor,
    sandstoneBump,
    metalTrimColor,
    contactShadow,
    setAnisotropy: (anisotropy: number) => {
      const a = Math.max(1, anisotropy);
      for (const tex of [courtColor, courtBump, sandstoneColor, sandstoneBump, metalTrimColor]) {
        tex.anisotropy = a;
        tex.needsUpdate = true;
      }
    },
    dispose: () => {
      courtColor.dispose();
      courtBump.dispose();
      sandstoneColor.dispose();
      sandstoneBump.dispose();
      metalTrimColor.dispose();
      contactShadow.dispose();
    },
  };
}

function makeCourtColorTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c9b492';
  ctx.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;
  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) {
      const shade = ((x + y) % 2 === 0 ? 5 : -5) + ((x * 7 + y * 13) % 5) - 2;
      ctx.fillStyle = `rgb(${198 + shade}, ${178 + shade}, ${146 + shade})`;
      ctx.fillRect(x * step + 1, y * step + 1, step - 2, step - 2);
    }
  }

  for (let i = 0; i < 700; i++) {
    const px = (i * 97) % size;
    const py = (i * 53 + Math.floor(i / 7) * 19) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 110, 84, 0.14)' : 'rgba(255, 250, 238, 0.16)';
    ctx.fillRect(px, py, 2, 2);
  }

  ctx.strokeStyle = 'rgba(122, 106, 84, 0.42)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= tiles; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(196, 140, 72, 0.26)';
  ctx.fillRect(0, 0, 8, 8);
  ctx.fillRect(size - 8, size - 8, 8, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(17, 17);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

function makeGrainBumpTexture(anisotropy: number, repX: number, repY: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 600; i++) {
    const x = (i * 73) % size;
    const y = (i * 41 + Math.floor(i / 5) * 23) % size;
    const v = 108 + ((i * 29) % 42);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = '#383838';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 4; i++) {
    const p = (i * size) / 4;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

function makeSandstoneTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d4ae84';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 6) {
    const wave = Math.sin(y * 0.14) * 8 + Math.cos(y * 0.05) * 4;
    ctx.fillStyle = `rgb(${Math.round(211 + wave)}, ${Math.round(174 + wave * 0.85)}, ${Math.round(134 + wave * 0.7)})`;
    ctx.fillRect(0, y, size, 6);
  }

  ctx.strokeStyle = 'rgba(116, 82, 52, 0.34)';
  ctx.lineWidth = 2;
  const rows = 6;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    const offset = r % 2 === 0 ? 0 : size / 4;
    for (let c = 0; c < 2; c++) {
      const x = (c * size) / 2 + offset;
      ctx.beginPath();
      ctx.moveTo(x % size, y);
      ctx.lineTo(x % size, y + rowH);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

function makeSandstoneBumpTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8a8a8a';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 4) {
    const v = Math.round(130 + Math.sin(y * 0.22) * 18);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 4);
  }

  ctx.strokeStyle = '#404040';
  ctx.lineWidth = 1.5;
  for (let r = 0; r < 6; r++) {
    const y = (r * size) / 6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

function makeMetalTrimTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const delta = ((y * 17) % 14) - 7;
    ctx.fillStyle = `rgb(${52 + delta}, ${66 + delta}, ${84 + delta})`;
    ctx.fillRect(0, y, size, 2);
  }

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(10, 14, 22, 0.72)');
  grad.addColorStop(0.55, 'rgba(10, 14, 22, 0.32)');
  grad.addColorStop(1, 'rgba(10, 14, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
