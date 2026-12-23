/** @file 验证测试包唯一版本位置、原地移动、覆盖拒绝与目录链接隔离，使用独占临时工程。 */
import { ok } from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import {
  organizeTestInstaller,
  readTestInstallerPaths,
  testInstallerPaths,
} from '../tools/test-installer-paths';

/** 创建独占的中文工程。@returns 工程位置及限制在本次临时目录的清理动作。 */
function installerFixture() {
  /** directory 是本测试独占根，project 保留中文、空格和方括号以验证字面路径。 */
  const directory = mkdtempSync(join(tmpdir(), 'zaiji-installer-'));
  const project = join(directory, '中文 工程 [测试]');
  mkdirSync(join(project, 'src-tauri'), { recursive: true });
  writeFileSync(
    join(project, 'src-tauri/tauri.test.conf.json'),
    JSON.stringify({ version: '0.1.0-test.37' }),
  );
  return {
    project,
    /** 只移除本测试创建的临时根。@returns 无返回值。 */
    cleanup(): void {
      ok(
        dirname(resolve(directory)) === resolve(tmpdir()) &&
          basename(directory).startsWith('zaiji-installer-'),
      );
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

it('完整版本映射到 NSIS/test.N，路径查询不创建交付目录', () => {
  /** fixture、paths 分别为匿名工程与从实际配置读取的位置。 */
  const fixture = installerFixture();
  try {
    const paths = readTestInstallerPaths(fixture.project);
    expect(paths.versionDirectory).toBe(
      join(fixture.project, 'src-tauri/target/release/bundle/nsis/test.37'),
    );
    expect(paths.installer).toBe(join(paths.versionDirectory, '崽记_0.1.0-test.37_x64-setup.exe'));
    expect(existsSync(paths.versionDirectory)).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

it.each(['../test.37', '0.1.0-test.37/../other', '0.1.0', '0.1.0-test.0', '0.1.0-test.01'])(
  '拒绝非法测试版本 %s，不能用版本字段改变输出范围',
  (version) => {
    expect(() => testInstallerPaths('项目', version)).toThrow('测试版本必须');
  },
);

it('原地归档后源包消失、字节一致，不在 artifacts 产生副本', () => {
  /** fixture、paths 指向同一个受控 NSIS 输出树。 */
  const fixture = installerFixture();
  try {
    const paths = readTestInstallerPaths(fixture.project);
    mkdirSync(paths.bundleDirectory, { recursive: true });
    writeFileSync(paths.rawInstaller, '本次安装包字节');
    expect(organizeTestInstaller(fixture.project)).toBe(paths.installer);
    expect(existsSync(paths.rawInstaller)).toBe(false);
    expect(readFileSync(paths.installer, 'utf8')).toBe('本次安装包字节');
    expect(existsSync(join(fixture.project, 'artifacts'))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

it('已有同版本包时同时保留既有包和新输入，禁止静默覆盖', () => {
  /** fixture、paths 用不同内容验证覆盖失败没有破坏任一份输入。 */
  const fixture = installerFixture();
  try {
    const paths = readTestInstallerPaths(fixture.project);
    mkdirSync(paths.versionDirectory, { recursive: true });
    writeFileSync(paths.rawInstaller, '新输入');
    writeFileSync(paths.installer, '已有包');
    expect(() => organizeTestInstaller(fixture.project)).toThrow('已有安装包');
    expect(readFileSync(paths.installer, 'utf8')).toBe('已有包');
    expect(readFileSync(paths.rawInstaller, 'utf8')).toBe('新输入');
  } finally {
    fixture.cleanup();
  }
});

it('原始包缺失时不把旧版本或目录当成本次包', () => {
  /** fixture 没有创建原始产物，归档必须明确失败。 */
  const fixture = installerFixture();
  try {
    expect(() => organizeTestInstaller(fixture.project)).toThrow('原始安装包不存在');
  } finally {
    fixture.cleanup();
  }
});

it('版本子目录是链接时拒绝移出 NSIS 范围', () => {
  /** fixture、paths 和 outside 均在本次临时根，链接不能令文件写到其他目录。 */
  const fixture = installerFixture();
  try {
    const paths = readTestInstallerPaths(fixture.project);
    const outside = join(fixture.project, 'outside');
    mkdirSync(paths.bundleDirectory, { recursive: true });
    mkdirSync(outside);
    writeFileSync(paths.rawInstaller, '原始包');
    symlinkSync(outside, paths.versionDirectory, 'junction');
    expect(() => organizeTestInstaller(fixture.project)).toThrow('不能是链接');
    expect(existsSync(paths.rawInstaller)).toBe(true);
    expect(existsSync(join(outside, basename(paths.installer)))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});
