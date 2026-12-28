/** @file 桌宠 3D 模型打包静态展示元数据与 `animations.tsv` 动作清单解析器。 */

/** 三款内置/扩展模型的标准展示元数据；新增 `*-3d` 目录时自动采用目录名兜底。 */
export const KNOWN_PET_MODEL_META: Readonly<
  Record<string, { shikigamiId: string; hero: string; skin: string; badge: string; rarity: string }>
> = {
  ootengu: { shikigamiId: '611', hero: '大天狗', skin: '高天铁羽', badge: 'UR', rarity: 'UR' },
  shiranui: { shikigamiId: '330', hero: '不知火', skin: '蝶步韶华', badge: '典藏', rarity: 'SSR' },
  'sp-huojinshen': {
    shikigamiId: 'sp-huojinshen',
    hero: '笼梦祸津神',
    skin: '初始',
    badge: 'SP',
    rarity: 'SP',
  },
};

/**
 * 从 `animations.tsv` 合成标准 `animations.json` 内容（跳过 2 帧静态口型位姿）。
 * @param tsv 原始 TSV 文本。
 * @returns 解析出的有效动作切片数组。
 */
export function parseAnimationsTsv(
  tsv: string,
): Array<{ name: string; frames: number; fps: number; duration: number }> {
  const lines = tsv.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length <= 1) return [];
  const headers = lines[0]!.split('\t');
  const idxName = headers.indexOf('name');
  const idxType = headers.indexOf('type');
  const idxFrames = headers.indexOf('frames');
  const idxFps = headers.indexOf('fps');
  const idxSeconds = headers.indexOf('seconds');
  const clips: Array<{ name: string; frames: number; fps: number; duration: number }> = [];
  for (const line of lines.slice(1)) {
    const cols = line.split('\t');
    const name = cols[idxName]?.trim();
    const type = cols[idxType]?.trim();
    if (!name || type === 'cached-static-pose') continue;
    const frames = Number(cols[idxFrames] ?? 0);
    if (!Number.isFinite(frames) || frames <= 2) continue;
    const fps = Number(cols[idxFps] ?? 30);
    const duration = Number(cols[idxSeconds] ?? 0);
    if (!Number.isFinite(duration) || duration <= 0) continue;
    clips.push({
      name,
      frames,
      fps: Number.isFinite(fps) && fps > 0 ? fps : 30,
      duration,
    });
  }
  return clips;
}
