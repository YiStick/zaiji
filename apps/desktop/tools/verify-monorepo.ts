/** @file 在纯源码或构建后检查单仓库的 Git、忽略规则、文件链接及 Tauri 读取组件契约。 */
import { ok } from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditRepositoryFiles } from './repository-files.ts';
import { auditConfigInvariants } from './verify-config-invariants.ts';
import { auditNonTsLineLimits } from './verify-line-limits.ts';
import { auditPs1Safety } from './verify-ps1-safety.ts';
import { auditRustSafety } from './verify-rust-safety.ts';
import { auditSafeDeletion } from './verify-safe-deletion.ts';

/** root 从脚本位置定位仓库，纯源码检查不要求安装前端依赖或已有 target。 */
const root = fileURLToPath(new URL('../../../', import.meta.url));
const gitRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  cwd: root,
  encoding: 'utf8',
}).trim();
ok(relative(root, gitRoot) === '', '工程必须由单仓库根目录统一管理');
/** listed 包含暂存及当前新增源码；删除的路径不以旧索引掩盖本次工作树布局。 */
const listed = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 ** 2,
  },
);
const files = [
  ...new Set(listed.split('\0').filter((file) => file && existsSync(resolve(root, file)))),
];
const audit = auditRepositoryFiles(root, files);
ok(audit.errors.length === 0, audit.errors.slice(0, 20).join('\n'));
const safeDeletion = auditSafeDeletion(root, files);
ok(
  safeDeletion.violations.length === 0,
  safeDeletion.violations
    .slice(0, 20)
    .map((item) => `${item.file} -> ${item.reason}`)
    .join('\n'),
);
const ps1Safety = auditPs1Safety(root, files);
ok(
  ps1Safety.violations.length === 0,
  ps1Safety.violations.map((item) => `${item.file} -> ${item.reason}`).join('\n'),
);
const configInvariants = auditConfigInvariants(root, files);
ok(
  configInvariants.length === 0,
  configInvariants.map((item) => `${item.file} -> ${item.reason}`).join('\n'),
);
const rustSafety = auditRustSafety(root, files);
ok(
  rustSafety.violations.length === 0,
  rustSafety.violations.map((item) => `${item.file} -> ${item.reason}`).join('\n'),
);
const lineLimits = auditNonTsLineLimits(root, files);
ok(
  lineLimits.length === 0,
  lineLimits.map((item) => `${item.file} -> 维护代码行数超限（${item.lines} > 200）`).join('\n'),
);
/** stages 必须只有本仓库文件，不允许无意提交嵌套仓库指针。 */
const stages = execFileSync('git', ['ls-files', '--stage', '-z'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 8 * 1024 ** 2,
});
ok(!stages.split('\0').some((entry) => entry.startsWith('160000 ')), '存在未约定的嵌套 Git 仓库');

/** ignored、allowed 同时核对隐私排除和必要源码不会被通配规则误伤。 */
const ignored = [
  'result-123.json',
  'identity-request-123.json',
  '123.done',
  '123.start',
  'apps/desktop/node_modules/example/index.js',
  'apps/desktop/src-tauri/target/debug/example.exe',
  'crates/multi-launch/target/debug/example.exe',
  'crates/live-reader/result-123.json',
  'crates/live-reader/identity-123.lock',
  'crates/live-reader/123.done',
  'crates/live-reader/123.start',
  'apps/desktop/startup-capture.etl',
  'probes/hunling-render-probe/role-10.png',
];
const allowed = [
  'pnpm-lock.yaml',
  'crates/multi-launch/Cargo.lock',
  'crates/live-reader/Cargo.lock',
  'apps/desktop/tests/fixtures/window-tiling.json',
  'crates/live-reader/agent/src/probe.py',
];
ok(
  !existsSync(resolve(root, 'apps/desktop/pnpm-lock.yaml')),
  '禁止在子目录保留第二份 pnpm-lock.yaml',
);
const ignoreResult = spawnSync('git', ['check-ignore', '--no-index', '--stdin', '-z'], {
  cwd: root,
  encoding: 'utf8',
  input: [...ignored, ...allowed].join('\0') + '\0',
});
ok(
  !ignoreResult.error && (ignoreResult.status === 0 || ignoreResult.status === 1),
  'Git 忽略规则检查失败',
);
const excluded = new Set(ignoreResult.stdout.split('\0').filter(Boolean));
for (const file of ignored) ok(excluded.has(file), `运行资料未被忽略：${file}`);
for (const file of allowed) ok(!excluded.has(file), `必要源码被忽略：${file}`);

/** 判断外部 JSON 是否可按字段读取。@param value 待检查值。@returns 是否为普通字典形状。 */
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** config 保留外部 JSON 的 unknown 边界，只有验证后才读取资源映射。 */
const nativeRoot = resolve(root, 'apps/desktop/src-tauri');
const config: unknown = JSON.parse(readFileSync(resolve(nativeRoot, 'tauri.conf.json'), 'utf8'));
ok(
  record(config) && record(config.bundle) && record(config.bundle.resources),
  'Tauri 资源配置无效',
);
/** allowedResourceRoots 限定 Tauri 打包资源只能落到读取器或内置双基准桌崽模型目录。 */
const allowedResourceRoots = [
  resolve('readers'),
  resolve('pet-models/shiranui'),
  resolve('pet-models/seimei'),
];
for (const [source, destination] of Object.entries(config.bundle.resources)) {
  ok(typeof destination === 'string' && !isAbsolute(source) && !isAbsolute(destination));
  /** location、local、inAllowedRoot 约束源文件和安装目标，静态模型资源始终核验存在性。 */
  const location = resolve(nativeRoot, source);
  const local = relative(root, location);
  const target = resolve(destination);
  const inAllowedRoot = allowedResourceRoots.some((allowedRoot) => {
    const output = relative(allowedRoot, target);
    return !output.startsWith('..') && !isAbsolute(output);
  });
  ok(local !== '..' && !local.startsWith(`..${sep}`) && !isAbsolute(local), '打包资源越出仓库');
  ok(inAllowedRoot, `打包资源安装目标未在白名单内：${destination}`);
  if (process.argv.includes('--built') || destination.startsWith('pet-models/')) {
    ok(existsSync(location), `打包资源尚未就绪：${source}`);
  }
}
console.info(
  JSON.stringify({
    files: files.length,
    markdown: audit.markdownCount,
    json: audit.jsonCount,
    resources: Object.keys(config.bundle.resources).length,
  }),
);
