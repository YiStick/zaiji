/** @file 验证 W3.5 终局签收矩阵：三风格×全配方 AAA 对比度、暗色扫码静区、三窗同步与 v1 样式物理清退。 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, render, renderHook } from '@testing-library/react';
import { SHIKIGAMI_THEME_ENTRIES } from '@zaiji/game-assets';
import type { DesignStyleId } from '@zaiji/ui';
import { QrCodeCard, SYSTEM_APPEARANCE_RECIPE, compileAppearance, contrastRatio } from '@zaiji/ui';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  APPEARANCE_STORAGE_KEY,
  resetAppearanceToSystemDefault,
  updateAppearanceState,
  useAppearanceStore,
} from '../../src/shared/stores/appearance-store';
import { getWorkloadSnapshot, updateWorkloadState } from '../../src/shared/stores/workload-store';

describe('W3.5 Zaiji 2.0 终局架构与多轴签收矩阵', () => {
  beforeEach(() => {
    localStorage.clear();
    resetAppearanceToSystemDefault();
    updateWorkloadState({ multiLaunching: false, calculatingSouls: false, windowHidden: false });
  });

  it('glass / obsidian / journal × 系统科技钴蓝及全部式神配方均达 AAA 正文对比度且三风格差异显著', () => {
    const styles: readonly DesignStyleId[] = ['glass', 'obsidian', 'journal'];
    const recipes = [
      SYSTEM_APPEARANCE_RECIPE,
      ...SHIKIGAMI_THEME_ENTRIES.map((item) => item.recipe),
    ];

    for (const style of styles) {
      for (const recipe of recipes) {
        const compiled = compileAppearance(style, recipe);
        const text1 = compiled.cssVars['--z-text-1']!;
        const surface = compiled.cssVars['--z-bg-surface']!;
        const canvas = compiled.cssVars['--z-bg-canvas']!;
        const accentFg = compiled.cssVars['--z-accent-fg']!;
        expect(contrastRatio(text1, surface)).toBeGreaterThanOrEqual(10);
        expect(contrastRatio(text1, canvas)).toBeGreaterThanOrEqual(10);
        expect(contrastRatio(accentFg, surface)).toBeGreaterThanOrEqual(4.5);
      }
    }

    const glassSys = compileAppearance('glass', SYSTEM_APPEARANCE_RECIPE);
    const journalSys = compileAppearance('journal', SYSTEM_APPEARANCE_RECIPE, {
      neutralSurface: 'washi',
    });
    const obsidianSys = compileAppearance('obsidian', SYSTEM_APPEARANCE_RECIPE);
    expect(glassSys.cssVars['--z-bg-canvas']).not.toBe(journalSys.cssVars['--z-bg-canvas']);
    expect(journalSys.cssVars['--z-shadow-card']).toContain('0 1px 0');
    expect(obsidianSys.isDark).toBe(true);
  });

  it('暗色模式二维码保留 8px 纯白扫码静区，跨窗口 storage 事件实时同步双轴外观与重负载静默', () => {
    updateAppearanceState({ style: 'obsidian', density: 'compact', neutralSurface: 'graphite' });
    expect(document.documentElement.dataset.style).toBe('obsidian');
    expect(document.documentElement.dataset.density).toBe('compact');
    expect(document.documentElement.dataset.neutral).toBe('graphite');

    const { container } = render(<QrCodeCard payloadText="#TA#ZAIJI20" qrSizePx={132} />);
    expect(container.querySelector('[data-quiet-zone="8px"]')).not.toBeNull();

    const { result } = renderHook(() => useAppearanceStore());
    act(() => {
      localStorage.setItem(
        APPEARANCE_STORAGE_KEY,
        JSON.stringify({
          version: 2,
          style: 'journal',
          recipeId: 'dream',
          neutralSurface: 'washi',
          density: 'comfortable',
          radius: 'round',
        }),
      );
      window.dispatchEvent(new StorageEvent('storage', { key: APPEARANCE_STORAGE_KEY }));
    });
    expect(result.current.style).toBe('journal');
    expect(result.current.recipeId).toBe('dream');

    updateWorkloadState({ calculatingSouls: true });
    expect(getWorkloadSnapshot().pauseAmbientEffects).toBe(true);
  });

  it('已物理清除全部 v1 历史主题 CSS、legacy-bridge.css 与旧 tools/ui-preview 目录', () => {
    const retiredPaths = [
      'src/shared/styles/theme-night.css',
      'src/shared/styles/theme-reading.css',
      'src/shared/styles/theme-data.css',
      'src/shared/styles/theme-caged-dream.css',
      'src/shared/styles/theme-caged-dream-data.css',
      'src/shared/styles/theme-colorful.css',
      'src/shared/styles/theme-palettes.css',
      'src/shared/styles/legacy-bridge.css',
      'tools/ui-preview',
    ];
    for (const rel of retiredPaths) {
      expect(existsSync(resolve(rel))).toBe(false);
    }
  });
});
