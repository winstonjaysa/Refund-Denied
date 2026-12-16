export type UpgradeId =
  | 'spring_kicker'
  | 'xray_arch'
  | 'auto_slicer'
  | 'magnet_crane'
  | 'turbo_belt'
  | 'shredder_overdrive';

export interface CustomReturnPayload {
  itemId: string;
  customerName: string;
  excuse: string;
}

export interface SaveData {
  version: number;
  cash: number;
  shiftNumber: number;
  bestDailyScore: number;
  bestDailyDate: string;
  totalProcessed: number;
  totalScamsShredded: number;
  totalLegitRefunded: number;
  lifetimeShreddedValue: number;
  bestCombo: number;
  muted: boolean;
  bgmMuted: boolean;
  upgrades: Record<UpgradeId, number>;
  discoveredItems: string[];
  goldCollection: string[];
  trophies: string[];
  vipHistory: Record<string, 'refund' | 'shred'>;
}

const STORAGE_KEY = 'return_denied_save_v1';

export function createDefaultSave(): SaveData {
  return {
    version: 2,
    cash: 0,
    shiftNumber: 1,
    bestDailyScore: 0,
    bestDailyDate: '',
    totalProcessed: 0,
    totalScamsShredded: 0,
    totalLegitRefunded: 0,
    lifetimeShreddedValue: 0,
    bestCombo: 0,
    muted: false,
    bgmMuted: false,
    upgrades: {
      spring_kicker: 0,
      xray_arch: 0,
      auto_slicer: 0,
      magnet_crane: 0,
      turbo_belt: 0,
      shredder_overdrive: 0,
    },
    discoveredItems: [],
    goldCollection: [],
    trophies: [],
    vipHistory: {},
  };
}

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const defaults = createDefaultSave();
    return {
      ...defaults,
      ...parsed,
      upgrades: {
        ...defaults.upgrades,
        ...(parsed.upgrades ?? {}),
      },
      discoveredItems: Array.isArray(parsed.discoveredItems)
        ? parsed.discoveredItems
        : [],
      goldCollection: Array.isArray(parsed.goldCollection)
        ? parsed.goldCollection
        : [],
      trophies: Array.isArray(parsed.trophies) ? parsed.trophies : [],
      vipHistory: parsed.vipHistory ?? {},
    };
  } catch {
    return createDefaultSave();
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota restrictions
  }
}

export function exportSaveCode(data: SaveData): string {
  const json = JSON.stringify(data);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function importSaveCode(code: string): SaveData | null {
  try {
    const trimmed = code.trim();
    const binary = atob(trimmed);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<SaveData>;
    if (typeof parsed.cash !== 'number' || typeof parsed.shiftNumber !== 'number') {
      return null;
    }
    const defaults = createDefaultSave();
    const merged: SaveData = {
      ...defaults,
      ...parsed,
      upgrades: {
        ...defaults.upgrades,
        ...(parsed.upgrades ?? {}),
      },
      discoveredItems: Array.isArray(parsed.discoveredItems)
        ? parsed.discoveredItems
        : [],
      goldCollection: Array.isArray(parsed.goldCollection)
        ? parsed.goldCollection
        : [],
      trophies: Array.isArray(parsed.trophies) ? parsed.trophies : [],
      vipHistory: parsed.vipHistory ?? {},
    };
    persistSaveData(merged);
    return merged;
  } catch {
    return null;
  }
}

export function encodeCustomReturnUrl(payload: CustomReturnPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const encoded = btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const url = new URL(window.location.href);
  url.searchParams.set('custom', encoded);
  return url.toString();
}

export function parseCustomReturnFromUrl(): CustomReturnPayload | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('custom');
    if (!raw) return null;
    const base64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const binary = atob(base64 + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<CustomReturnPayload>;
    if (
      typeof parsed.itemId === 'string' &&
      typeof parsed.customerName === 'string' &&
      typeof parsed.excuse === 'string'
    ) {
      return {
        itemId: parsed.itemId,
        customerName: parsed.customerName.slice(0, 32),
        excuse: parsed.excuse.slice(0, 96),
      };
    }
    return null;
  } catch {
    return null;
  }
}
