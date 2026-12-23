/** @file 统一测试安装包的版本目录与原地归档，禁止覆盖既有版本或移出 NSIS 输出目录。 */
import { ok } from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** 同一个 NSIS 输出树中的原始产物与唯一交付位置。 */
interface TestInstallerPaths {
  /** version 是完整应用版本，tag 是 test.N 目录名称。 */
  readonly version: string;
  readonly tag: string;
  /** bundleDirectory、versionDirectory 分别为 NSIS 根与本版本目录。 */
  readonly bundleDirectory: string;
  readonly versionDirectory: string;
  /** rawInstaller 仅在 Tauri 刚完成打包时存在，归档后仅保留 installer。 */
  readonly rawInstaller: string;
  readonly installer: string;
  /** manifest 与 log 均跟随最终安装包，不写入 artifacts。 */
  readonly manifest: string;
  readonly log: string;
}

/** 计算发布测试包位置。@param projectRoot 工程根目录。@param version 完整 test.N 版本。@returns 同一输出树中的路径，非法版本报错。 */
export function testInstallerPaths(projectRoot: string, version: string): TestInstallerPaths {
  /** match 只允许数字版本和正整数测试序号，不能注入目录或分隔符。 */
  const match = /^\d+\.\d+\.\d+-(test\.[1-9]\d*)$/.exec(version);
  ok(match, '测试版本必须为 x.y.z-test.N，N 为正整数');
  /** bundleDirectory、versionDirectory、name 分别为原生输出树、版本子目录与包名。 */
  const bundleDirectory = resolve(projectRoot, 'src-tauri/target/release/bundle/nsis');
  const versionDirectory = join(bundleDirectory, match[1]);
  const name = `崽记_${version}_x64-setup.exe`;
  const installer = join(versionDirectory, name);
  return {
    version,
    tag: match[1],
    bundleDirectory,
    versionDirectory,
    rawInstaller: join(bundleDirectory, name),
    installer,
    manifest: `${installer}.manifest.json`,
    log: join(versionDirectory, 'build.log'),
  };
}

/** 读取当前测试版本。@param projectRoot 工程根目录。@returns 已校验的完整路径，不修改文件。 */
export function readTestInstallerPaths(projectRoot: string): TestInstallerPaths {
  /** config 是外部 JSON，读取版本前必须检查实际对象和字段类型。 */
  const config: unknown = JSON.parse(
    readFileSync(join(projectRoot, 'src-tauri/tauri.test.conf.json'), 'utf8'),
  );
  ok(
    config &&
      typeof config === 'object' &&
      !Array.isArray(config) &&
      'version' in config &&
      typeof config.version === 'string',
    '测试配置缺少有效版本',
  );
  return testInstallerPaths(projectRoot, config.version);
}

/** 原地归档本次安装包。@param projectRoot 工程根目录。@returns 唯一最终路径，使用重命名而非复制，碰撞或目录链接报错。 */
export function organizeTestInstaller(projectRoot: string): string {
  /** paths 只从当前配置派生；expectedRoot 用真实项目路径限制归档范围。 */
  const paths = readTestInstallerPaths(projectRoot);
  const expectedRoot = join(realpathSync(projectRoot), 'src-tauri/target/release/bundle/nsis');
  ok(
    existsSync(paths.rawInstaller) && lstatSync(paths.rawInstaller).isFile(),
    '本次原始安装包不存在',
  );
  ok(!lstatSync(paths.rawInstaller).isSymbolicLink(), '原始安装包不能是链接');
  ok(realpathSync(paths.bundleDirectory) === expectedRoot, 'NSIS 输出目录实际路径不符');
  if (existsSync(paths.versionDirectory))
    ok(!lstatSync(paths.versionDirectory).isSymbolicLink(), '版本目录不能是链接');
  mkdirSync(paths.versionDirectory, { recursive: true });
  ok(
    realpathSync(paths.versionDirectory) === join(expectedRoot, paths.tag),
    '版本目录越出 NSIS 输出范围',
  );
  ok(
    !existsSync(paths.installer) && !existsSync(paths.manifest),
    '该版本已有安装包或校验记录，请使用新版本号',
  );
  renameSync(paths.rawInstaller, paths.installer);
  return paths.installer;
}
