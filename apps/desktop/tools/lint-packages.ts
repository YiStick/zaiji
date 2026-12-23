/** @file 以仓库根目录为工作目录执行五大内部子包（packages/*）ESLint 与跨包单向依赖检查。 */
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 通过模块自身位置推导工具目录、客户端目录与仓库根目录。 */
const toolsDir = dirname(fileURLToPath(import.meta.url));
const helperRoot = resolve(toolsDir, '..');
const repoRoot = resolve(helperRoot, '../..');
const eslintBin = resolve(helperRoot, 'node_modules/eslint/bin/eslint.js');
const configPath = resolve(toolsDir, 'eslint-packages.config.ts');

/** 目标覆盖五大内部子包源码、单测及 UI 预览站，禁止使用壳字符串拼接。 */
const targets = [
  'packages/logger/src',
  'packages/logger/tests',
  'packages/ui/src',
  'packages/ui/tests',
  'packages/ui/playground',
  'packages/game-assets/src',
  'packages/game-assets/tests',
  'packages/stage3d/src',
  'packages/stage3d/tests',
  'packages/asset-extractor/src',
  'packages/asset-extractor/tests',
];

const result = spawnSync(process.execPath, [eslintBin, '--config', configPath, ...targets], {
  cwd: repoRoot,
  stdio: 'inherit',
  windowsHide: true,
});

if (result.error) {
  console.error('五大子包 ESLint 启动失败：', result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
