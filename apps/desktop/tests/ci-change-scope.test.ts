/** @file 验证 CI 变更路径甄别器：纯文档放行、前端/四子包/Rust 四子域精准联动与未知路径 Fail-closed 兜底。 */
import { describe, expect, it } from 'vitest';
import { classifyChangedFiles } from '../../../tools/ci-change-scope.ts';

describe('CI 变更路径甄别器', () => {
  it('纯文档与协作模板变更仅走前置门禁，跳过全部 Windows 构建', () => {
    const scope = classifyChangedFiles([
      'README.md',
      'CONTRIBUTING.md',
      'SECURITY.md',
      'AGENTS.md',
      'docs/soul-scoring-rulebook.md',
      'crates/multi-launch/README.md',
      'apps/desktop/references/notes.md',
      '.github/ISSUE_TEMPLATE/config.yml',
      '.github/PULL_REQUEST_TEMPLATE.md',
    ]);
    expect(scope.runFrontend).toBe(false);
    expect(scope.runDesktop).toBe(false);
    expect(scope.runRust).toBe(false);
    expect(scope.forceAll).toBe(false);

    const nsisScope = classifyChangedFiles([
      'README.md',
      'apps/desktop/references/tauri-nsis-2.12.4/installer.nsi',
    ]);
    expect(nsisScope.forceAll).toBe(true);
    expect(nsisScope.runFrontend).toBe(true);
    expect(nsisScope.runDesktop).toBe(true);
    expect(nsisScope.runRust).toBe(true);
  });

  it('独立离线提取台 TS 仅触发前端静态与五子包覆盖率，不触发桌面端覆盖率或 Rust', () => {
    const scope = classifyChangedFiles(['packages/asset-extractor/src/studio/App.tsx']);
    expect(scope.runFrontend).toBe(true);
    expect(scope.runDesktop).toBe(false);
    expect(scope.runRust).toBe(false);
  });

  it('四大运行态子包与桌面端前端同时触发前端静态与桌面端覆盖率，跳过 Rust', () => {
    const uiScope = classifyChangedFiles(['packages/ui/src/Button.tsx']);
    expect(uiScope.runFrontend).toBe(true);
    expect(uiScope.runDesktop).toBe(true);
    expect(uiScope.runRust).toBe(false);

    const desktopScope = classifyChangedFiles(['apps/desktop/src/App.tsx']);
    expect(desktopScope.runFrontend).toBe(true);
    expect(desktopScope.runDesktop).toBe(true);
    expect(desktopScope.runRust).toBe(false);
  });

  it('内置默认桌崽打包资源同时联动前端、桌面端与 Tauri 原生壳检查', () => {
    const scope = classifyChangedFiles([
      'apps/desktop/public/assets/pets/shiranui-3d/shiranui.glb',
    ]);
    expect(scope.runFrontend).toBe(true);
    expect(scope.runDesktop).toBe(true);
    expect(scope.runRust).toBe(true);
    expect(scope.runRustDesktopNative).toBe(true);
    expect(scope.runRustMultiLaunch).toBe(false);
    expect(scope.runRustReader).toBe(false);
    expect(scope.runRustProbes).toBe(false);
  });

  it('Rust 四个子域按真实依赖精准触发', () => {
    const mlScope = classifyChangedFiles(['crates/multi-launch/src/lib.rs']);
    expect(mlScope.runFrontend).toBe(false);
    expect(mlScope.runDesktop).toBe(false);
    expect(mlScope.runRust).toBe(true);
    expect(mlScope.runRustMultiLaunch).toBe(true);
    expect(mlScope.runRustDesktopNative).toBe(true);
    expect(mlScope.runRustReader).toBe(false);
    expect(mlScope.runRustProbes).toBe(false);

    const readerScope = classifyChangedFiles(['crates/live-reader/agent/src/probe.py']);
    expect(readerScope.runRustReader).toBe(true);
    expect(readerScope.runRustDesktopNative).toBe(true);
    expect(readerScope.runRustMultiLaunch).toBe(false);
    expect(readerScope.runRustProbes).toBe(false);

    const tauriScope = classifyChangedFiles(['apps\\desktop\\src-tauri\\src\\lib.rs']);
    expect(tauriScope.runRustDesktopNative).toBe(true);
    expect(tauriScope.runRustMultiLaunch).toBe(false);
    expect(tauriScope.runRustReader).toBe(false);
    expect(tauriScope.runRustProbes).toBe(false);

    const probeScope = classifyChangedFiles([
      'probes/resource-probe/src/main.rs',
      'packages/asset-extractor/unpacker-rs/src/main.rs',
    ]);
    expect(probeScope.runRust).toBe(true);
    expect(probeScope.runRustProbes).toBe(true);
    expect(probeScope.runRustMultiLaunch).toBe(false);
    expect(probeScope.runRustReader).toBe(false);
    expect(probeScope.runRustDesktopNative).toBe(false);
  });

  it('文档混杂代码时仅按代码规则触发，不被文档白名单稀释', () => {
    const scope = classifyChangedFiles(['README.md', 'crates/multi-launch/src/window.rs']);
    expect(scope.runRust).toBe(true);
    expect(scope.runRustMultiLaunch).toBe(true);
    expect(scope.runRustDesktopNative).toBe(true);
    expect(scope.runFrontend).toBe(false);
  });

  it('公共基础设施、未归类路径与显式 forceAll 全部 Fail-closed 强制全量', () => {
    for (const sample of [
      ['.github/workflows/ci.yml'],
      ['pnpm-lock.yaml'],
      ['tools/check.ps1'],
      ['apps/desktop/tools/verify-monorepo.ts'],
      ['unexpected-top-dir/file.txt'],
    ]) {
      const scope = classifyChangedFiles(sample);
      expect(scope.forceAll).toBe(true);
      expect(scope.runFrontend).toBe(true);
      expect(scope.runDesktop).toBe(true);
      expect(scope.runRust).toBe(true);
      expect(scope.runRustMultiLaunch).toBe(true);
      expect(scope.runRustReader).toBe(true);
      expect(scope.runRustDesktopNative).toBe(true);
      expect(scope.runRustProbes).toBe(true);
    }

    const forced = classifyChangedFiles(['README.md'], true);
    expect(forced.forceAll).toBe(true);
    expect(forced.runRust).toBe(true);
  });
});
