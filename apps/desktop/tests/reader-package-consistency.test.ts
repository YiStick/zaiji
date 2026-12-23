/** @file 核对读取器真实库名、安装资源和模拟桥接输入一致，防止测试旧版 DLL 却打包新版。 */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** 本测试读取维护文件原文，不连接实际账号或游戏进程。 */
const bundle = readFileSync('src-tauri/tauri.conf.json', 'utf8');
const smoke = readFileSync('../../crates/live-reader/tests/test_bridge_smoke.ps1', 'utf8');
const verifier = readFileSync('tools/verify-test-installer.ts', 'utf8');
const devFast = readFileSync('tools/dev-fast.ts', 'utf8');
const nativePaths = readFileSync('src-tauri/src/reader/reader_paths.rs', 'utf8');
const launcherWhitelist = readFileSync('../../crates/live-reader/launcher/src/validate.rs', 'utf8');

it.each(['agent', 'identity-agent', 'location-agent'])(
  '%s 的构建库名与打包、启动器白名单及桥接测试保持一致',
  (component) => {
    /** manifest 是当前组件清单，lib 只查找实际库声明，不误取 package 名称。 */
    const manifest = readFileSync(`../../crates/live-reader/${component}/Cargo.toml`, 'utf8');
    const lib = /\[lib\]([\s\S]*?)(?:\r?\n\[|$)/.exec(manifest)?.[1];
    const name = lib && /^name\s*=\s*"([^"]+)"/m.exec(lib)?.[1];
    expect(name, '组件必须声明实际 DLL 库名').toBeTruthy();
    /** filename 必须同时出现在发布资源、清单验证器、快速开发脚本、客户端路径、启动器白名单和桥接测试中。 */
    const filename = `${name}.dll`;
    expect(bundle).toContain(filename);
    expect(verifier).toContain(filename);
    expect(devFast).toContain(filename);
    expect(nativePaths).toContain(filename);
    expect(launcherWhitelist).toContain(`"${name}"`);
    expect(smoke).toContain(filename);
  },
);
