import { join, relative } from 'node:path';
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { type CostumeAssets } from '../shared/types';
import { isDev } from './desktopWindows';

/**
 * 扫描某形象的整套动画资产（电脑端渲染与手机端 /assets 接口共用）。
 * 目录结构：
 *   character/<形象>/idle.png happy.png ...   → 姿态单图（文件名去扩展名 = 姿态名）
 *   character/<形象>/dance/01.png 02.png ...  → 姿态帧动画（目录名 = 姿态名，覆盖同名单图语义）
 *   character/<形象>/random/<动画名>/...      → 随机池
 *   character/<形象>/timed/idle-HHMM/...      → 时段池
 */
export function scanCostume(costume: string): CostumeAssets {
  const extRe = /\.(png|webp|apng)$/i; // 序列帧仅用 png/webp/apng（gif 有黑底问题已弃用）
  const DEFAULT_FRAME_MS = 125;
  const EMPTY: CostumeAssets = { poses: {}, random: [], timed: [] };
  // 白名单校验，防路径穿越
  if (costume !== 'default' && costume !== 'superman' && costume !== 'pajamas') return EMPTY;
  const charDir = join(__dirname, isDev ? '../../src/renderer/public/character' : '../dist/character');
  const root = join(charDir, costume);
  const rel = `character/${costume}`;

  /**
   * 读子目录内 frame.txt，支持单个数字或按帧排列的逗号/空格分隔数字；不存在/无效则返回默认。
   * 例如 500,600,1200 表示第三帧停留更久。
   */
  const readFrameMs = (dir: string, frameCount: number): number | number[] => {
    try {
      const raw = readFileSync(join(dir, 'frame.txt'), 'utf8').trim();
      const parts = raw.split(/[,\s]+/).filter(Boolean);
      const values = parts.map(Number);
      if (values.length === 1 && Number.isFinite(values[0]) && values[0] >= 16 && values[0] <= 2000) return values[0];
      if (values.length === frameCount && values.every(n => Number.isFinite(n) && n >= 16 && n <= 2000)) return values;
    } catch {
      /* frame.txt 不存在或读失败 → 用默认 */
    }
    return DEFAULT_FRAME_MS;
  };
  /** 列出某目录下按文件名排序的帧文件（相对 character 根的完整路径） */
  const listFrames = (dir: string): string[] => {
    try {
      return readdirSync(dir)
        .filter((f) => extRe.test(f))
        .sort()
        .map((f) => `${dir === root ? rel : `${rel}/${relative(root, dir)}`}/${f}`);
    } catch {
      return [];
    }
  };
  /** 列出某目录下所有子目录 */
  const listSubDirs = (dir: string): string[] => {
    try {
      return readdirSync(dir).filter((f) => {
        try {
          return statSync(join(dir, f)).isDirectory();
        } catch {
          return false;
        }
      });
    } catch {
      return [];
    }
  };

  try {
    const result: CostumeAssets = { poses: {}, random: [], timed: [] };

    // ① 形象根目录：文件 → 姿态单图；子目录（排除 random/timed）→ 姿态帧动画
    const entries = readdirSync(root, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.isFile() && extRe.test(ent.name)) {
        const poseName = ent.name.replace(extRe, '');
        result.poses[poseName] = { kind: 'image', src: `${rel}/${ent.name}` };
      } else if (ent.isDirectory() && ent.name !== 'random' && ent.name !== 'timed') {
        const frames = listFrames(join(root, ent.name));
        if (frames.length > 0) {
          result.poses[ent.name] = { kind: 'anim', frames, frameMs: readFrameMs(join(root, ent.name), frames.length) };
        }
      }
    }

    // ② 随机池：random/ 下任意名子目录
    for (const dirName of listSubDirs(join(root, 'random'))) {
      const frames = listFrames(join(root, 'random', dirName));
      if (frames.length > 0) {
        const frameMs = readFrameMs(join(root, 'random', dirName), frames.length);
        result.random.push({ dir: dirName, frames, frameMs });
        // 窗口联动的视频姿态复用随机池里的吃东西动画。
        if (dirName === 'eat') result.poses.eat = { kind: 'anim', frames, frameMs };
      }
    }

    // ③ 时段池：timed/idle-HHMM（HHMM 仅取「小时」生效）
    for (const dirName of listSubDirs(join(root, 'timed'))) {
      const m = dirName.match(/^idle-(\d{2})\d{2}$/i);
      if (!m) continue;
      const frames = listFrames(join(root, 'timed', dirName));
      if (frames.length > 0) {
        result.timed.push({ hour: parseInt(m[1], 10), frames, frameMs: readFrameMs(join(root, 'timed', dirName), frames.length) });
      }
    }
    return result;
  } catch {
    // 目录不存在（如某形象还没有素材）→ 空清单，渲染进程回退占位形象
    return EMPTY;
  }
}
