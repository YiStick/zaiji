/** @file 视频自动抽帧与截图多区域双解码提取工具：验真 `ES'` 方案并重建无损 PNG 二维码。 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSchemeQr } from './soul-schemes/qr-reference.ts';
import { scanImageBufferForSchemes, type ScannedSchemeMatch } from './soul-scheme-payload.ts';

/** 支持扫描的图片扩展名。 */
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
/** 支持自动抽帧的视频扩展名。 */
const VIDEO_EXTENSIONS = new Set(['.mp4', '.mkv', '.webm', '.mov']);
/** 默认待扫描投喂目录（相对仓库根目录）。 */
const DEFAULT_INBOX = resolve('references/community-soul-guides/inbox');

/** 命令行参数结构。 */
export interface CollectCliOptions {
  readonly inputPath: string;
  readonly outDir?: string;
  readonly ffmpegPath?: string;
}

/** 单个提取并去重后的御魂方案条目。 */
export interface CollectedSchemeItem extends ScannedSchemeMatch {
  readonly sourceFile: string;
  readonly captureSource: 'image' | 'video-frame';
  readonly rebuiltPngPath?: string;
}

/** 批量提取任务返回汇总。 */
export interface CollectRunSummary {
  readonly scannedFiles: number;
  readonly extractedCount: number;
  readonly items: readonly CollectedSchemeItem[];
}

/**
 * 解析命令行参数，支持 `<输入路径>`、`--out <输出目录>` 与 `--ffmpeg <路径>`。
 * @param argv 命令行参数列表（不含 node 与脚本路径）。
 * @returns 结构化运行参数。
 */
export function parseCollectArgs(argv: readonly string[]): CollectCliOptions {
  let inputPath = DEFAULT_INBOX;
  let outDir: string | undefined;
  let ffmpegPath: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--out' && argv[i + 1]) {
      outDir = resolve(argv[++i]);
    } else if (token === '--ffmpeg' && argv[i + 1]) {
      ffmpegPath = argv[++i];
    } else if (!token.startsWith('--')) {
      inputPath = resolve(token);
    }
  }
  return { inputPath, outDir, ffmpegPath };
}

/**
 * 检查可用的 `ffmpeg` 可执行文件；未安装或路径无效时返回 null。
 * @param explicit 用户通过 `--ffmpeg` 显式指定的路径。
 * @returns 可直接调用的命令或路径，不可用时返回 null。
 */
export function resolveFfmpegExecutable(explicit?: string): string | null {
  const candidate = explicit?.trim() || 'ffmpeg';
  const probe = spawnSync(candidate, ['-version'], { stdio: 'ignore' });
  return probe.status === 0 ? candidate : null;
}

/**
 * 对视频按每秒 1 帧 + 场景切换（`gt(scene,0.2)`）抽取 PNG 关键帧。
 * @param videoPath 视频绝对路径。
 * @param frameDir 临时帧输出目录。
 * @param ffmpegExe 已核实的 ffmpeg 路径。
 * @returns 按时间顺序排列的帧图片路径列表。
 */
export function extractVideoFrames(
  videoPath: string,
  frameDir: string,
  ffmpegExe: string,
): string[] {
  const filter = "select='gt(scene,0.2)+isnan(prev_selected_t)+gte(t-prev_selected_t,1)'";
  const outputPattern = join(frameDir, 'frame-%05d.png');
  const result = spawnSync(
    ffmpegExe,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      videoPath,
      '-vf',
      filter,
      '-vsync',
      'vfr',
      outputPattern,
    ],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) {
    throw new Error(
      `ffmpeg 抽帧失败（${basename(videoPath)}）：${result.stderr?.trim() || '未知错误'}`,
    );
  }
  return readdirSync(frameDir)
    .filter((name) => name.endsWith('.png'))
    .sort()
    .map((name) => join(frameDir, name));
}

/** 收集目标路径下的全部图片与视频文件（支持单文件或单层/递归目录）。 */
function listMediaFiles(targetPath: string): { images: string[]; videos: string[] } {
  if (!existsSync(targetPath)) {
    throw new Error(`输入路径不存在：${targetPath}`);
  }
  const images: string[] = [];
  const videos: string[] = [];
  const visit = (current: string): void => {
    const stat = statSync(current);
    if (stat.isDirectory()) {
      for (const entry of readdirSync(current).sort()) {
        visit(join(current, entry));
      }
      return;
    }
    const ext = extname(current).toLowerCase();
    if (IMAGE_EXTENSIONS.has(ext)) images.push(current);
    else if (VIDEO_EXTENSIONS.has(ext)) videos.push(current);
  };
  visit(targetPath);
  return { images, videos };
}

/**
 * 扫描图片或视频文件/目录，双解码验证 `ES'` 载荷并按需输出重建的无损 PNG 与 JSON 清单。
 * @param inputPath 待扫描的单文件或目录路径。
 * @param options 输出目录与可选 ffmpeg 路径。
 * @returns 去重后的完整提取汇总。
 */
export async function collectSchemesFromPath(
  inputPath: string,
  options: { readonly outDir?: string; readonly ffmpegPath?: string } = {},
): Promise<CollectRunSummary> {
  const { images, videos } = listMediaFiles(inputPath);
  let ffmpegExe: string | null = null;
  if (videos.length > 0) {
    ffmpegExe = resolveFfmpegExecutable(options.ffmpegPath);
    if (!ffmpegExe) {
      throw new Error(
        '检测到待扫描视频文件，但本机未找到 ffmpeg。请先安装 ffmpeg 并加入 PATH，或通过 --ffmpeg <路径> 指定可执行文件。',
      );
    }
  }
  const deduped = new Map<string, CollectedSchemeItem>();
  const ingestMatches = (
    matches: readonly ScannedSchemeMatch[],
    sourceFile: string,
    captureSource: 'image' | 'video-frame',
  ): void => {
    for (const match of matches) {
      if (deduped.has(match.payload)) continue;
      deduped.set(match.payload, { ...match, sourceFile, captureSource });
    }
  };
  for (const imagePath of images) {
    const matches = await scanImageBufferForSchemes(readFileSync(imagePath));
    ingestMatches(matches, imagePath, 'image');
  }
  for (const videoPath of videos) {
    const workDir = mkdtempSync(join(tmpdir(), 'zaiji-scheme-frames-'));
    try {
      const frames = extractVideoFrames(videoPath, workDir, ffmpegExe as string);
      for (const framePath of frames) {
        const matches = await scanImageBufferForSchemes(readFileSync(framePath));
        ingestMatches(matches, videoPath, 'video-frame');
      }
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  }

  const items: CollectedSchemeItem[] = [];
  if (options.outDir) mkdirSync(options.outDir, { recursive: true });
  let index = 0;
  for (const item of deduped.values()) {
    index += 1;
    if (!options.outDir) {
      items.push(item);
      continue;
    }
    const pngName = `scheme-${String(index).padStart(2, '0')}-${item.kind}.png`;
    const pngPath = join(options.outDir, pngName);
    writeFileSync(pngPath, await renderSchemeQr(item.payload));
    items.push({ ...item, rebuiltPngPath: pngPath });
  }
  if (options.outDir) {
    writeFileSync(
      join(options.outDir, 'extracted-schemes.json'),
      `${JSON.stringify(items, null, 2)}\n`,
    );
  }
  return { scannedFiles: images.length + videos.length, extractedCount: items.length, items };
}

/** 直接作为独立 CLI 入口运行时执行扫描并打印 JSON 摘要。 */
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cli = parseCollectArgs(process.argv.slice(2));
  const summary = await collectSchemesFromPath(cli.inputPath, cli);
  console.info(JSON.stringify(summary, null, 2));
}
