import * as THREE from 'three';

export interface ArenaTextureSet {
  courtColor: THREE.CanvasTexture;
  courtBump: THREE.CanvasTexture;
  sandstoneColor: THREE.CanvasTexture;
  sandstoneBump: THREE.CanvasTexture;
  metalTrimColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createArenaTextures(maxAnisotropy: number): ArenaTextureSet {
  const courtColor = makeCourtColorTexture(maxAnisotropy);
  const courtBump = makeGrainBumpTexture(maxAnisotropy, 16, 16);
  const sandstoneColor = makeSandstoneTexture(maxAnisotropy);
  const sandstoneBump = makeSandstoneBumpTexture(maxAnisotropy);
  const metalTrimColor = makeMetalTrimTexture(maxAnisotropy);
  const contactShadow = makeContactShadowTexture();

  return {
    courtColor,
    courtBump,
    sandstoneColor,
    sandstoneBump,
    metalTrimColor,
    contactShadow,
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

function makeCourtColorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Sun-warmed travertine / sport arena tile (calibrated for outdoor key sun without white-out glare)
  ctx.fillStyle = '#c9b492';
  ctx.fillRect(0, 0, size, size);

  // Subtle tile variation
  const tiles = 4;
  const step = size / tiles;
  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) {
      const shade = ((x + y) % 2 === 0 ? 5 : -5) + ((x * 7 + y * 13) % 5) - 2;
      ctx.fillStyle = `rgb(${198 + shade}, ${178 + shade}, ${146 + shade})`;
      ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
    }
  }

  // Fine mineral speckles
  for (let i = 0; i < 2400; i++) {
    const px = (i * 97) % size;
    const py = (i * 53 + Math.floor(i / 7) * 19) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 110, 84, 0.14)' : 'rgba(255, 250, 238, 0.18)';
    ctx.fillRect(px, py, 2, 2);
  }

  // Crisp inlaid sport court grout lines
  ctx.strokeStyle = 'rgba(132, 116, 94, 0.42)';
  ctx.lineWidth = 3;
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

  // Accent corner chevron micro-marks
  ctx.fillStyle = 'rgba(196, 140, 72, 0.25)';
  ctx.fillRect(0, 0, 14, 14);
  ctx.fillRect(size - 14, size - 14, 14, 14);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(17, 17);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeGrainBumpTexture(maxAnisotropy: number, repX: number, repY: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3200; i++) {
    const x = (i * 73) % size;
    const y = (i * 41 + Math.floor(i / 5) * 23) % size;
    const v = 108 + ((i * 29) % 42);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Recessed tile seams
  ctx.strokeStyle = '#383838';
  ctx.lineWidth = 2;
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
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeSandstoneTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d9b58e';
  ctx.fillRect(0, 0, size, size);

  // Horizontal sandstone geological strata bands
  for (let y = 0; y < size; y += 8) {
    const wave = Math.sin(y * 0.08) * 9 + Math.cos(y * 0.03) * 5;
    ctx.fillStyle = `rgb(${Math.round(216 + wave)}, ${Math.round(179 + wave * 0.85)}, ${Math.round(140 + wave * 0.7)})`;
    ctx.fillRect(0, y, size, 8);
  }

  // Architectural block seams
  ctx.strokeStyle = 'rgba(122, 86, 56, 0.32)';
  ctx.lineWidth = 3;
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

  // Crisp subtle wear grain
  for (let i = 0; i < 1800; i++) {
    const x = (i * 89) % size;
    const y = (i * 61 + Math.floor(i / 9) * 13) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(95, 65, 38, 0.1)' : 'rgba(255, 245, 225, 0.14)';
    ctx.fillRect(x, y, 3, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeSandstoneBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8a8a8a';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 6) {
    const v = Math.round(130 + Math.sin(y * 0.12) * 18);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 6);
  }

  ctx.strokeStyle = '#404040';
  ctx.lineWidth = 2;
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
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeMetalTrimTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, size, size);

  // Brushed metallic horizontal streaks
  for (let y = 0; y < size; y += 2) {
    const delta = ((y * 17) % 14) - 7;
    ctx.fillStyle = `rgb(${52 + delta}, ${66 + delta}, ${84 + delta})`;
    ctx.fillRect(0, y, size, 2);
  }

  // Subtle geometric panel seam
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(10, 14, 22, 0.72)');
  grad.addColorStop(0.55, 'rgba(10, 14, 22, 0.32)');
  grad.addColorStop(1, 'rgba(10, 14, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
