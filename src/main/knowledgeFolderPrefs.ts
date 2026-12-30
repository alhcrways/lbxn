import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { WinBounds } from '../shared/types';

export interface KnowledgeFolderPrefs { pinned: boolean; bounds?: WinBounds }

export function readKnowledgeFolderPrefs(file: string): KnowledgeFolderPrefs {
  try {
    if (!existsSync(file)) return { pinned: false };
    const value = JSON.parse(readFileSync(file, 'utf8'));
    const b = value.bounds;
    const bounds = b && [b.x, b.y, b.width, b.height].every(Number.isFinite) && b.width >= 260 && b.height >= 240
      ? { x: b.x, y: b.y, width: b.width, height: b.height } : undefined;
    return { pinned: value.pinned === true, bounds };
  } catch { return { pinned: false }; }
}

export function saveKnowledgeFolderPrefs(file: string, prefs: KnowledgeFolderPrefs) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file + '.tmp', JSON.stringify(prefs), 'utf8');
  renameSync(file + '.tmp', file);
}
