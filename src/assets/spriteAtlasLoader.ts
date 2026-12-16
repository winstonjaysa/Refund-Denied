import { ASSET_URLS } from '../core/constants';
import { ITEM_CATALOG, type ItemSheetKey } from '../data/itemCatalog';
import { UPGRADES_CATALOG } from '../data/upgradesCatalog';
import type { UpgradeId } from '../core/saveManager';

export type VfxSpriteId =
  | 'cardboard_burst'
  | 'spark_explosion'
  | 'slice_swoosh'
  | 'splatter_green'
  | 'splatter_red'
  | 'comic_starburst';

export type DiegeticUiId =
  | 'stamp_green'
  | 'stamp_red'
  | 'stamp_frame_green'
  | 'stamp_frame_red'
  | 'receipt_paper'
  | 'lcd_bezel'
  | 'service_bell'
  | 'clipboard';

export interface ProcessedSprite {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  dataUrl: string;
}

export interface ClockDialGeometry {
  /** Normalized 0..1 coordinates inside the cropped alarm_clock sprite */
  cx: number;
  cy: number;
  r: number;
}

export interface SpriteAtlas {
  deskImage: HTMLImageElement;
  paperGrain: HTMLCanvasElement;
  items: Record<string, ProcessedSprite>;
  itemShadows: Record<string, HTMLCanvasElement>;
  itemXray: Record<string, HTMLCanvasElement>;
  alarmClockDial: ClockDialGeometry;
  upgrades: Record<UpgradeId, ProcessedSprite>;
  vfx: Record<VfxSpriteId, ProcessedSprite>;
  ui: Record<DiegeticUiId, ProcessedSprite>;
}

const VFX_GRID: Array<{ id: VfxSpriteId; row: number; col: number; chromaKey?: boolean; hollowSeeds?: Array<[number, number]> }> = [
  { id: 'cardboard_burst', row: 0, col: 0, hollowSeeds: [[0.5, 0.5]] },
  { id: 'spark_explosion', row: 0, col: 1 },
  { id: 'slice_swoosh', row: 0, col: 2 },
  { id: 'splatter_green', row: 1, col: 0, chromaKey: true },
  { id: 'splatter_red', row: 1, col: 1, chromaKey: true },
  { id: 'comic_starburst', row: 1, col: 2 },
];

const DIEGETIC_ROIS: Record<
  DiegeticUiId,
  { x0: number; y0: number; x1: number; y1: number; chromaKey?: boolean; maxSize?: number }
> = {
  stamp_green: { x0: 0.04, y0: 0.03, x1: 0.49, y1: 0.27, maxSize: 260 },
  stamp_red: { x0: 0.51, y0: 0.03, x1: 0.96, y1: 0.27, maxSize: 260 },
  stamp_frame_green: { x0: 0.04, y0: 0.26, x1: 0.49, y1: 0.42, chromaKey: true, maxSize: 320 },
  stamp_frame_red: { x0: 0.51, y0: 0.26, x1: 0.96, y1: 0.42, chromaKey: true, maxSize: 320 },
  receipt_paper: { x0: 0.06, y0: 0.42, x1: 0.46, y1: 0.74, maxSize: 340 },
  lcd_bezel: { x0: 0.46, y0: 0.42, x1: 0.96, y1: 0.63, maxSize: 380 },
  service_bell: { x0: 0.05, y0: 0.74, x1: 0.46, y1: 0.97, maxSize: 240 },
  clipboard: { x0: 0.48, y0: 0.63, x1: 0.95, y1: 0.97, maxSize: 380 },
};

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(new Error(`Failed to load ${url}: ${String(err)}`));
    img.src = url;
  });
}

function isNearWhite(r: number, g: number, b: number, threshold = 235): boolean {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  return minC >= threshold && maxC - minC <= 26;
}

interface Band {
  start: number;
  end: number;
}

function findProjectionBands(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  axis: 'y' | 'x',
  expectedCount: number,
  rangeStart = 0,
  rangeEnd?: number
): Band[] {
  const limit = axis === 'y' ? h : w;
  const crossStart = rangeStart;
  const crossEnd = rangeEnd ?? (axis === 'y' ? w : h);
  const step = 2;
  const counts = new Uint32Array(limit);

  if (axis === 'y') {
    for (let y = 0; y < h; y++) {
      let c = 0;
      for (let x = crossStart; x < crossEnd; x += step) {
        const idx = (y * w + x) * 4;
        if (!isNearWhite(data[idx], data[idx + 1], data[idx + 2], 238)) {
          c++;
        }
      }
      counts[y] = c;
    }
  } else {
    for (let x = 0; x < w; x++) {
      let c = 0;
      for (let y = crossStart; y < crossEnd; y += step) {
        const idx = (y * w + x) * 4;
        if (!isNearWhite(data[idx], data[idx + 1], data[idx + 2], 238)) {
          c++;
        }
      }
      counts[x] = c;
    }
  }

  const rawBands: Band[] = [];
  let inBand = false;
  let bandStart = 0;
  const minPixels = 3;
  for (let i = 0; i < limit; i++) {
    if (counts[i] >= minPixels) {
      if (!inBand) {
        inBand = true;
        bandStart = i;
      }
    } else if (inBand) {
      rawBands.push({ start: bandStart, end: i - 1 });
      inBand = false;
    }
  }
  if (inBand) {
    rawBands.push({ start: bandStart, end: limit - 1 });
  }

  // Merge tiny sub-gaps (e.g. disconnected debris specks belonging to the same sprite)
  const merged: Band[] = [];
  const gapTolerance = Math.round(limit * 0.018);
  for (const b of rawBands) {
    if (merged.length > 0 && b.start - merged[merged.length - 1].end <= gapTolerance) {
      merged[merged.length - 1].end = b.end;
    } else {
      merged.push({ ...b });
    }
  }

  // Filter out tiny noise bands if we have more than expected
  const significant = merged.filter((b) => b.end - b.start >= limit * 0.04);
  if (significant.length === expectedCount) {
    return significant;
  }

  // Fallback: evenly split across the overall active span
  const spanStart = significant.length > 0 ? significant[0].start : 0;
  const spanEnd = significant.length > 0 ? significant[significant.length - 1].end : limit - 1;
  const bands: Band[] = [];
  const cellSize = (spanEnd - spanStart) / expectedCount;
  for (let i = 0; i < expectedCount; i++) {
    bands.push({
      start: Math.floor(spanStart + i * cellSize),
      end: Math.ceil(spanStart + (i + 1) * cellSize),
    });
  }
  return bands;
}

function keyOutWhiteMatte(
  srcCanvas: HTMLCanvasElement,
  options: { chromaKey?: boolean; hollowSeeds?: Array<[number, number]>; maxSize?: number } = {}
): ProcessedSprite {
  const { chromaKey = false, hollowSeeds, maxSize = 240 } = options;
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const ctx = srcCanvas.getContext('2d', { willReadFrequently: true })!;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  if (chromaKey) {
    // Chroma/luminance keying for hollow ink stamps & splatter rings
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const distFromWhite = Math.sqrt(
        (255 - r) * (255 - r) + (255 - g) * (255 - g) + (255 - b) * (255 - b)
      );
      if (distFromWhite < 24) {
        d[i + 3] = 0;
      } else if (distFromWhite < 85) {
        d[i + 3] = Math.round(((distFromWhite - 24) / 61) * 255);
      }
    }
  } else {
    // Exterior BFS flood-fill from cell edges so interior whites (eyeballs, ceramic mugs, earbud cases) stay solid!
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const enqueueIfWhite = (x: number, y: number, strictThresh = 228) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      const p = y * w + x;
      if (visited[p]) return;
      const idx = p * 4;
      if (isNearWhite(d[idx], d[idx + 1], d[idx + 2], strictThresh)) {
        visited[p] = 1;
        queue[tail++] = p;
      }
    };

    for (let x = 0; x < w; x++) {
      enqueueIfWhite(x, 0, 224);
      enqueueIfWhite(x, h - 1, 224);
    }
    for (let y = 0; y < h; y++) {
      enqueueIfWhite(0, y, 224);
      enqueueIfWhite(w - 1, y, 224);
    }

    if (hollowSeeds) {
      for (const [nx, ny] of hollowSeeds) {
        const sx = Math.round(nx * (w - 1));
        const sy = Math.round(ny * (h - 1));
        for (let oy = -6; oy <= 6; oy += 2) {
          for (let ox = -6; ox <= 6; ox += 2) {
            enqueueIfWhite(sx + ox, sy + oy, 240);
          }
        }
      }
    }

    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const y = (p - x) / w;
      d[p * 4 + 3] = 0;

      if (x > 0) enqueueIfWhite(x - 1, y, 226);
      if (x < w - 1) enqueueIfWhite(x + 1, y, 226);
      if (y > 0) enqueueIfWhite(x, y - 1, 226);
      if (y < h - 1) enqueueIfWhite(x, y + 1, 226);
    }

    // 1-pixel exterior anti-alias feather pass to eliminate white JPEG halos next to dark ink
    const edgeMask = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (visited[p]) continue;
        if (
          visited[p - 1] ||
          visited[p + 1] ||
          visited[p - w] ||
          visited[p + w]
        ) {
          edgeMask[p] = 1;
        }
      }
    }

    for (let p = 0; p < w * h; p++) {
      if (!edgeMask[p]) continue;
      const idx = p * 4;
      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (lum > 185 && chroma < 34) {
        const alphaFactor = Math.max(0, Math.min(1, (242 - lum) / 57));
        d[idx + 3] = Math.round(alphaFactor * 255);
        // Darken halo pixel slightly toward comic ink #1E1B18
        d[idx] = Math.round(r * 0.55 + 30 * 0.45);
        d[idx + 1] = Math.round(g * 0.55 + 27 * 0.45);
        d[idx + 2] = Math.round(b * 0.55 + 24 * 0.45);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // Tight bounding-box crop with 4px bleed padding
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return {
      canvas: srcCanvas,
      width: w,
      height: h,
      dataUrl: srcCanvas.toDataURL('image/png'),
    };
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const pad = 4;
  const scale = Math.min(1, maxSize / Math.max(cropW, cropH));
  const outW = Math.max(16, Math.round((cropW + pad * 2) * scale));
  const outH = Math.max(16, Math.round((cropH + pad * 2) * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d')!;
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(
    srcCanvas,
    minX,
    minY,
    cropW,
    cropH,
    pad * scale,
    pad * scale,
    cropW * scale,
    cropH * scale
  );

  return {
    canvas: outCanvas,
    width: outW,
    height: outH,
    dataUrl: outCanvas.toDataURL('image/png'),
  };
}

function createSilhouetteShadow(sprite: ProcessedSprite): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = sprite.width;
  c.height = sprite.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(sprite.canvas, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 12) continue;
    d[i] = 18;
    d[i + 1] = 20;
    d[i + 2] = 25;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Removes the baked-in static hands from the alarm_clock sprite's cream dial
 * while preserving the red housing, twin bells, and outer minute ticks, and
 * returns the exact normalized dial circle (cx, cy, r) so live ticking hands
 * draw directly inside the artwork with zero "clock-inside-clock" overlap.
 */
function cleanAlarmClockDial(sprite: ProcessedSprite | undefined): ClockDialGeometry {
  const fallback: ClockDialGeometry = { cx: 0.5, cy: 0.58, r: 0.27 };
  if (!sprite) return fallback;

  const w = sprite.width;
  const h = sprite.height;
  const ctx = sprite.canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return fallback;

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  // Locate bright warm-cream dial interior pixels in the clock body region
  const xStart = Math.floor(w * 0.2);
  const xEnd = Math.ceil(w * 0.8);
  const yStart = Math.floor(h * 0.28);
  const yEnd = Math.ceil(h * 0.88);

  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;

  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      const idx = (y * w + x) * 4;
      const a = d[idx + 3];
      if (a < 220) continue;
      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];
      // Warm cream / ivory dial face (excludes red casing & dark ink hands)
      if (r > 205 && g > 195 && b > 165 && r - b < 55 && Math.abs(r - g) < 28) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        rSum += r;
        gSum += g;
        bSum += b;
        count++;
      }
    }
  }

  if (count < 40 || maxX - minX < 16 || maxY - minY < 16) {
    return fallback;
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const radius = Math.min(maxX - minX, maxY - minY) * 0.5;
  const fillR = Math.round(rSum / count);
  const fillG = Math.round(gSum / count);
  const fillB = Math.round(bSum / count);

  // Paint out only the static printed hands inside the inner 70% of the dial
  // so outer tick marks, shading rim, and red bezel stay 100% crisp and untouched
  const clearRadius = radius * 0.7;
  const clearSq = clearRadius * clearRadius;
  const softOuter = radius * 0.76;

  for (let y = Math.max(0, Math.floor(cy - softOuter)); y <= Math.min(h - 1, Math.ceil(cy + softOuter)); y++) {
    for (let x = Math.max(0, Math.floor(cx - softOuter)); x <= Math.min(w - 1, Math.ceil(cx + softOuter)); x++) {
      const dx = x - cx;
      const dy = y - cy;
      const distSq = dx * dx + dy * dy;
      if (distSq > softOuter * softOuter) continue;

      const idx = (y * w + x) * 4;
      if (d[idx + 3] < 200) continue;
      const lum = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
      // Only repaint dark ink / anti-aliased hand edges, leaving clean cream intact
      if (lum < 210) {
        const dist = Math.sqrt(distSq);
        const blend = distSq <= clearSq ? 1 : Math.max(0, 1 - (dist - clearRadius) / (softOuter - clearRadius));
        d[idx] = Math.round(d[idx] + (fillR - d[idx]) * blend);
        d[idx + 1] = Math.round(d[idx + 1] + (fillG - d[idx + 1]) * blend);
        d[idx + 2] = Math.round(d[idx + 2] + (fillB - d[idx + 2]) * blend);
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  sprite.dataUrl = sprite.canvas.toDataURL('image/png');

  return {
    cx: cx / w,
    cy: cy / h,
    r: radius / Math.min(w, h),
  };
}

function createXraySilhouette(sprite: ProcessedSprite): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = sprite.width;
  c.height = sprite.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(sprite.canvas, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a < 18) continue;
    const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    // Invert dark ink lines into bright glowing radiographic cyan edges!
    const bone = Math.pow(1 - lum, 0.72);
    d[i] = Math.round(45 + bone * 140); // R
    d[i + 1] = Math.round(195 + bone * 60); // G
    d[i + 2] = Math.round(240 + bone * 15); // B
    d[i + 3] = Math.round(a * (0.55 + bone * 0.45));
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createPaperGrainCanvas(): HTMLCanvasElement {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  let seed = 133742;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = (seed >>> 24) & 255;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function sliceGridSheet(
  img: HTMLImageElement,
  rows: number,
  cols: number
): HTMLCanvasElement[][] {
  const work = document.createElement('canvas');
  work.width = img.naturalWidth;
  work.height = img.naturalHeight;
  const ctx = work.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const fullData = ctx.getImageData(0, 0, work.width, work.height).data;

  const rowBands = findProjectionBands(fullData, work.width, work.height, 'y', rows);
  const grid: HTMLCanvasElement[][] = [];

  for (let r = 0; r < rows; r++) {
    const rb = rowBands[r];
    const colBands = findProjectionBands(
      fullData,
      work.width,
      work.height,
      'x',
      cols,
      rb.start,
      rb.end
    );
    const rowCanvases: HTMLCanvasElement[] = [];
    for (let c = 0; c < cols; c++) {
      const cb = colBands[c];
      const pad = 8;
      const sx = Math.max(0, cb.start - pad);
      const sy = Math.max(0, rb.start - pad);
      const sw = Math.min(work.width - sx, cb.end - cb.start + pad * 2);
      const sh = Math.min(work.height - sy, rb.end - rb.start + pad * 2);

      const cell = document.createElement('canvas');
      cell.width = Math.max(16, sw);
      cell.height = Math.max(16, sh);
      cell.getContext('2d')!.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      rowCanvases.push(cell);
    }
    grid.push(rowCanvases);
  }

  return grid;
}

let cachedAtlasPromise: Promise<SpriteAtlas> | null = null;

export function loadSpriteAtlas(onProgress?: (pct: number, stage: string) => void): Promise<SpriteAtlas> {
  if (cachedAtlasPromise) return cachedAtlasPromise;

  cachedAtlasPromise = (async () => {
    onProgress?.(10, 'Loading desk & comic sprite sheets...');
    const [
      deskImage,
      itemsBaseImg,
      itemsScamsImg,
      itemsCursedImg,
      itemsChaosImg,
      upgradesImg,
      vfxImg,
      diegeticUiImg,
    ] = await Promise.all([
      loadImage(ASSET_URLS.desk),
      loadImage(ASSET_URLS.itemsBase),
      loadImage(ASSET_URLS.itemsScams),
      loadImage(ASSET_URLS.itemsCursed),
      loadImage(ASSET_URLS.itemsChaos),
      loadImage(ASSET_URLS.upgrades),
      loadImage(ASSET_URLS.vfx),
      loadImage(ASSET_URLS.diegeticUi),
    ]);

    onProgress?.(42, 'Slicing 64 return items & matting comic ink...');
    const sheetGrids: Record<ItemSheetKey, HTMLCanvasElement[][]> = {
      itemsBase: sliceGridSheet(itemsBaseImg, 4, 4),
      itemsScams: sliceGridSheet(itemsScamsImg, 4, 4),
      itemsCursed: sliceGridSheet(itemsCursedImg, 4, 4),
      itemsChaos: sliceGridSheet(itemsChaosImg, 4, 4),
    };

    const items: Record<string, ProcessedSprite> = {};
    const itemShadows: Record<string, HTMLCanvasElement> = {};
    const itemXray: Record<string, HTMLCanvasElement> = {};

    for (const spec of ITEM_CATALOG) {
      const cell = sheetGrids[spec.sheet][spec.row][spec.col];
      const sprite = keyOutWhiteMatte(cell, {
        hollowSeeds: spec.hollowSeeds,
        maxSize: 210,
      });
      items[spec.id] = sprite;
      itemShadows[spec.id] = createSilhouetteShadow(sprite);
      itemXray[spec.id] = createXraySilhouette(sprite);
    }

    // Clean the baked static hands from alarm_clock so live hands animate natively inside its own dial
    const alarmClockDial = cleanAlarmClockDial(items.alarm_clock);

    onProgress?.(72, 'Extracting contraptions & VFX sprites...');
    const upgradeGrid = sliceGridSheet(upgradesImg, 2, 3);
    const upgrades = {} as Record<UpgradeId, ProcessedSprite>;
    for (const spec of UPGRADES_CATALOG) {
      upgrades[spec.id] = keyOutWhiteMatte(upgradeGrid[spec.row][spec.col], {
        maxSize: 240,
      });
    }

    const vfxGrid = sliceGridSheet(vfxImg, 2, 3);
    const vfx = {} as Record<VfxSpriteId, ProcessedSprite>;
    for (const entry of VFX_GRID) {
      vfx[entry.id] = keyOutWhiteMatte(vfxGrid[entry.row][entry.col], {
        chromaKey: entry.chromaKey,
        hollowSeeds: entry.hollowSeeds,
        maxSize: 240,
      });
    }

    onProgress?.(88, 'Extracting rubber stamps, brass bell & LCD bezel...');
    const ui = {} as Record<DiegeticUiId, ProcessedSprite>;
    for (const [id, roi] of Object.entries(DIEGETIC_ROIS) as Array<
      [DiegeticUiId, (typeof DIEGETIC_ROIS)[DiegeticUiId]]
    >) {
      const sx = Math.round(roi.x0 * diegeticUiImg.naturalWidth);
      const sy = Math.round(roi.y0 * diegeticUiImg.naturalHeight);
      const sw = Math.round((roi.x1 - roi.x0) * diegeticUiImg.naturalWidth);
      const sh = Math.round((roi.y1 - roi.y0) * diegeticUiImg.naturalHeight);
      const cell = document.createElement('canvas');
      cell.width = sw;
      cell.height = sh;
      cell.getContext('2d')!.drawImage(diegeticUiImg, sx, sy, sw, sh, 0, 0, sw, sh);
      ui[id] = keyOutWhiteMatte(cell, {
        chromaKey: roi.chromaKey,
        maxSize: roi.maxSize ?? 300,
      });
    }

    onProgress?.(100, 'Ready for shift!');
    return {
      deskImage,
      paperGrain: createPaperGrainCanvas(),
      items,
      itemShadows,
      itemXray,
      alarmClockDial,
      upgrades,
      vfx,
      ui,
    };
  })();

  return cachedAtlasPromise;
}
