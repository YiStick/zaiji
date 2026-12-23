/** @file 将 `public/assets/pets/*-3d` 打包为独立模型 ZIP、计算 SHA-256 并生成 `pet-catalog.json`。 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildZipBuffer, type ZipEntryInput } from './zip-writer.ts';

/** 打包配置项。 */
export interface PackPetModelsOptions {
  /** 原始桌宠素材根目录，默认为 `public/assets/pets`。 */
  sourceDir?: string;
  /** 输出目录，用于存放 `<model_id>.zip` 与 `pet-catalog.json`。 */
  outDir?: string;
  /** 统一写入清单的模型包版本号。 */
  version?: string;
}

/** 写入 `pet-catalog.json` 的单个模型元数据。 */
interface PackedModelRecord {
  id: string;
  shikigamiId?: string;
  hero: string;
  skin: string;
  badge: string;
  rarity: string;
  version: string;
  assetFile: string;
  sizeBytes: number;
  sha256: string;
  modelFile: string;
  actionCount: number;
}

/** 三款已有模型的展示元数据；新增 `*-3d` 目录时自动采用目录名兜底。 */
const knownMeta: Readonly<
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

/** 打包时排除的非运行期溯源及备份文件。 */
const excludedFileNames = new Set(['source.json']);

/** 与 Rust 侧 `pet_model_archive.rs` / `pet_model_protocol.rs` 完全一致的允许扩展名白名单。 */
const allowedExtensions = new Set([
  '.glb',
  '.gltf',
  '.json',
  '.png',
  '.webp',
  '.jpg',
  '.jpeg',
  '.bin',
  '.tsv',
]);

/** 递归收集目录下所有符合白名单的运行期文件，按相对路径字典序排列确保产物可复现。@param rootDir 模型根目录。@param currentDir 当前遍历目录。@returns 文件列表。 */
function collectRuntimeFiles(rootDir: string, currentDir: string): ZipEntryInput[] {
  const results: ZipEntryInput[] = [];
  for (const name of readdirSync(currentDir).sort()) {
    if (name.startsWith('.') || excludedFileNames.has(name) || name.endsWith('.bak')) continue;
    const fullPath = join(currentDir, name);
    const info = statSync(fullPath);
    if (info.isDirectory()) {
      results.push(...collectRuntimeFiles(rootDir, fullPath));
    } else if (info.isFile() && allowedExtensions.has(extname(name).toLowerCase())) {
      results.push({
        name: relative(rootDir, fullPath).replace(/\\/g, '/'),
        data: readFileSync(fullPath),
      });
    }
  }
  return results;
}

/** 从 `animations.tsv` 合成标准 `animations.json` 内容（跳过 2 帧静态口型位姿）。@param tsv 原始 TSV 文本。@returns 解析出的动作数组。 */
function parseAnimationsTsv(
  tsv: string,
): Array<{ name: string; frames: number; fps: number; duration: number }> {
  const lines = tsv.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length <= 1) return [];
  const headers = lines[0].split('\t');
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
    const fps = Number(cols[idxFps] ?? 30);
    const duration = Number(cols[idxSeconds] ?? 0);
    if (!Number.isFinite(duration) || duration <= 0) continue;
    clips.push({
      name,
      frames: Number.isFinite(frames) ? frames : 0,
      fps: Number.isFinite(fps) ? fps : 30,
      duration,
    });
  }
  return clips;
}

/** 扫描并打包所有 `*-3d` 模型目录，生成对应 ZIP 与 `pet-catalog.json`。@param options 打包路径与版本配置。@returns 清单记录数组。 */
export function packPetModels(options: PackPetModelsOptions = {}): PackedModelRecord[] {
  const sourceDir = resolve(options.sourceDir ?? 'public/assets/pets');
  const outDir = resolve(options.outDir ?? 'dist-pet-models');
  const version = options.version ?? '1.0.0';
  mkdirSync(outDir, { recursive: true });

  const modelDirs = readdirSync(sourceDir)
    .filter((name) => name.endsWith('-3d') && statSync(join(sourceDir, name)).isDirectory())
    .sort();

  const records: PackedModelRecord[] = [];
  for (const dirName of modelDirs) {
    const modelId = dirName.slice(0, -3);
    const fullDir = join(sourceDir, dirName);
    const entries = collectRuntimeFiles(fullDir, fullDir);
    const modelFile =
      entries.find((item) => item.name === `${modelId}.glb`)?.name ??
      entries.find((item) => item.name.endsWith('.glb') && !item.name.includes('/'))?.name;
    if (!modelFile) throw new Error(`目录 ${dirName} 缺少主模型 .glb 文件`);

    /** 若未提供 `animations.json` 但存在 `animations.tsv`，自动合成标准清单写入压缩包。 */
    let actionCount = 0;
    const animJsonEntry = entries.find((item) => item.name === 'animations.json');
    if (animJsonEntry) {
      const parsed: unknown = JSON.parse(animJsonEntry.data.toString('utf8'));
      actionCount = Array.isArray(parsed) ? parsed.length : 0;
    } else {
      const tsvEntry = entries.find((item) => item.name === 'animations.tsv');
      if (tsvEntry) {
        const clips = parseAnimationsTsv(tsvEntry.data.toString('utf8'));
        actionCount = clips.length;
        entries.push({
          name: 'animations.json',
          data: Buffer.from(`${JSON.stringify(clips, null, 2)}\n`, 'utf8'),
        });
      }
    }

    const zipBuffer = buildZipBuffer(entries);
    const assetFile = `${modelId}.zip`;
    writeFileSync(join(outDir, assetFile), zipBuffer);
    const sha256 = createHash('sha256').update(zipBuffer).digest('hex');
    const meta = knownMeta[modelId];
    records.push({
      id: modelId,
      shikigamiId: meta?.shikigamiId,
      hero: meta?.hero ?? modelId,
      skin: meta?.skin ?? '默认',
      badge: meta?.badge ?? '3D',
      rarity: meta?.rarity ?? 'SSR',
      version,
      assetFile,
      sizeBytes: zipBuffer.length,
      sha256,
      modelFile,
      actionCount,
    });
  }

  const catalog = {
    version: 1,
    generatedAt: new Date().toISOString(),
    models: records,
  };
  writeFileSync(join(outDir, 'pet-catalog.json'), `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  return records;
}

/** 解析命令行参数并执行打包，作为独立 CLI 入口调用。@returns 无返回值。 */
function runCli(): void {
  const args = process.argv.slice(2);
  const readFlag = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const records = packPetModels({
    sourceDir: readFlag('--source'),
    outDir: readFlag('--out'),
    version: readFlag('--version'),
  });
  for (const item of records) {
    const mb = (item.sizeBytes / (1024 * 1024)).toFixed(2);
    console.log(`[pack-pet-models] ${item.assetFile} (${mb} MB) sha256=${item.sha256}`);
  }
  console.log(`[pack-pet-models] 已生成 pet-catalog.json，共 ${records.length} 个模型包。`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli();
}
