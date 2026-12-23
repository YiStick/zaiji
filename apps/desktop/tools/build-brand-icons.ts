/** @file 从用户选定的统一崽字源稿生成多尺寸 PNG 与 ICO，避免临时缩放。 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** root 为工程根目录，branding 为品牌源稿目录，icons 为原生图标目录。 */
const root = resolve(import.meta.dirname, '..');
const branding = resolve(root, 'public/assets/branding');
const icons = resolve(root, 'src-tauri/icons');
/** smallOutput 保存小字标派生稿；webSizes 提供网页与侧栏所需的精确尺寸。 */
const smallOutput = resolve(root, '.asset-cache/brand-icons');
const webSizes = resolve(branding, 'sizes');
/** smallSizes 覆盖 Windows 常用缩放、侧栏及 Store 图标，全部使用选定的同一字标。 */
const smallSizes = [
  16, 20, 24, 30, 32, 36, 40, 42, 44, 48, 50, 60, 64, 71, 72, 80, 84, 89, 96, 126, 128,
];
/** 网页仅保留正在使用的六种尺寸；原生 ICO 和 Windows 图标仍使用完整尺寸集合。 */
const webRequiredSizes = new Set([16, 42, 48, 64, 84, 126]);
/** icoSizes 为 ICO 中的独立帧，均从选定源稿派生。 */
const icoSizes = [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 128, 256];

/**
 * 使用工程现有 Tauri CLI 缩放和转换素材，不修改源稿像素。
 * @param source 已选定的 PNG 源稿路径。
 * @param output 派生图输出目录。
 * @param sizes 指定尺寸时仅生成 PNG，省略时生成完整平台图标。
 * @returns 无；CLI 失败时停止，避免继续打包旧文件。
 */
function generateIcons(source: string, output: string, sizes?: readonly number[]): void {
  /** args 为传递给 Node/Tauri 的独立参数，不经过命令行字符串拼接。 */
  const args = [
    resolve(root, 'node_modules/@tauri-apps/cli/tauri.js'),
    'icon',
    source,
    '--output',
    output,
  ];
  /** size 为单个目标像素尺寸。 */
  for (const size of sizes ?? []) args.push('--png', String(size));
  /** result 为 CLI 退出状态；继承输出便于核对每张派生图。 */
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Tauri 图标生成失败：${result.status}`);
}

/**
 * 把 PNG 帧封装为带 Alpha 的 ICO，不重新采样或修改各帧。
 * @returns 无；写入原生图标和网页备用 ICO。
 */
function writeIco(): void {
  /** frames 保存已生成的 PNG；directory 保存 ICO 头和每帧的索引。 */
  const frames: Buffer[] = [];
  const directory = Buffer.alloc(6 + 16 * icoSizes.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(icoSizes.length, 4);
  /** offset 为下一帧在文件中的位置；index 为当前帧编号。 */
  let offset = directory.length;
  let index = 0;
  /** size 为该帧像素尺寸，小于 128 时读取专门生成的目标尺寸 PNG。 */
  for (const size of icoSizes) {
    /** filename 为 Tauri 对该尺寸的命名；frame 为未经修改的 PNG 数据。 */
    const filename = size === 256 ? '128x128@2x.png' : `${size}x${size}.png`;
    const frame = readFileSync(resolve(size < 128 ? smallOutput : icons, filename));
    /** entry 为当前帧的索引起点，256 在 ICO 索引中记为 0。 */
    const entry = 6 + 16 * index;
    directory.writeUInt8(size === 256 ? 0 : size, entry);
    directory.writeUInt8(size === 256 ? 0 : size, entry + 1);
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(frame.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    frames.push(frame);
    offset += frame.length;
    index += 1;
  }
  /** ico 是完整多尺寸容器，原生和网页备用文件共用同一份内容。 */
  const ico = Buffer.concat([directory, ...frames]);
  writeFileSync(resolve(icons, 'icon.ico'), ico);
  writeFileSync(resolve(branding, 'pingan-zai-favicon.ico'), ico);
}

generateIcons(resolve(branding, 'pingan-zai-source.png'), icons);
generateIcons(resolve(branding, 'pingan-zai-source.png'), smallOutput, smallSizes);
mkdirSync(webSizes, { recursive: true });
/** size 为网页预览、favicon 和高密度侧栏提供的独立像素尺寸。 */
for (const size of smallSizes) {
  /** filename 为 Tauri 生成的标准尺寸文件名。 */
  const filename = `${size}x${size}.png`;
  if (webRequiredSizes.has(size))
    copyFileSync(resolve(smallOutput, filename), resolve(webSizes, filename));
  if (size <= 96) copyFileSync(resolve(smallOutput, filename), resolve(icons, filename));
}
/** size 为 Windows 小型商店徽标尺寸，复用对应小字标。 */
for (const size of [30, 44, 71, 89]) {
  copyFileSync(
    resolve(smallOutput, `${size}x${size}.png`),
    resolve(icons, `Square${size}x${size}Logo.png`),
  );
}
copyFileSync(resolve(smallOutput, '50x50.png'), resolve(icons, 'StoreLogo.png'));
copyFileSync(resolve(smallOutput, '128x128.png'), resolve(branding, 'pingan-zai-mark.png'));
copyFileSync(resolve(smallOutput, '32x32.png'), resolve(branding, 'pingan-zai-favicon.png'));
writeIco();
