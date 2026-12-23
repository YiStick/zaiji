/** @file 分区 2：主题设置卡片（外观风格、精简主题配色画廊与庭院背景绘卷）。 */
import { useState } from 'react';
import { ShikigamiThemeGallery } from '@zaiji/game-assets';
import type { AppearanceRecipe, DesignStyleId } from '@zaiji/ui';
import { Button, Card, SectionHeader, SegmentedControl } from '@zaiji/ui';
import {
  resetAppearanceToSystemDefault,
  selectDesignStyle,
  updateAppearanceState,
  useAppearanceStore,
} from '../../shared/stores/appearance-store';
import { OfficialBannerSettings } from './OfficialBannerSettings';
import type { ThemeId } from './theme-options';
import './settings-panel.css';

/** 外观风格 3 选 1 展示选项与通俗说明（固定单行长度防止切风格产生高度抖动）。 */
const STYLE_OPTIONS: readonly {
  readonly value: DesignStyleId;
  readonly label: string;
  readonly summary: string;
}[] = [
  { value: 'glass', label: '现代科技', summary: '清爽通透，轻盈冷岩层次配细腻微描边' },
  { value: 'obsidian', label: '极简暗色', summary: '沉静护眼，深邃炭黑配清晰高对比文字' },
  { value: 'journal', label: '平安手账', summary: '温润雅致，和纸质感配东方手账留白' },
];

/** ThemeSettingsCard 的输入与交互契约，兼容应用层主题回调。 */
export interface ThemeSettingsCardProps {
  /** 当前生效的兼容主题编号。 */
  readonly theme: ThemeId;
  /** 选择并保存兼容主题的回调。 */
  readonly selectTheme: (theme: ThemeId) => void;
}

/**
 * 渲染分区 2「主题设置」：外观风格切换、恢复默认外观、精简式神主题画廊与庭院背景绘卷。
 * @param props 兼容旧主题编号及切换回调。
 * @returns 主题设置分区卡片。
 */
export function ThemeSettingsCard({ selectTheme }: ThemeSettingsCardProps) {
  const appearance = useAppearanceStore();
  const [feedback, setFeedback] = useState('');
  const activeStyleMeta =
    STYLE_OPTIONS.find((item) => item.value === appearance.style) ?? STYLE_OPTIONS[0];

  /** 选择配色并同步更新兼容主题键。@param recipe 目标配色配方。 */
  function handleSelectRecipe(recipe: AppearanceRecipe): void {
    updateAppearanceState({ recipeId: recipe.id, neutralSurface: 'auto' });
    if (recipe.id === 'dream' || recipe.id === 'phoenix' || recipe.id === 'fox') {
      selectTheme(recipe.id);
    }
    setFeedback(`已切换至「${recipe.name}」主题配色`);
  }

  /** 切换指定主题配方的收藏置顶状态。@param recipeId 目标配方编号。 */
  function handleToggleFavorite(recipeId: string): void {
    const next = new Set(appearance.favoriteIds);
    if (next.has(recipeId)) next.delete(recipeId);
    else next.add(recipeId);
    updateAppearanceState({ favoriteIds: [...next] });
  }

  return (
    <section
      className="panel settings-section theme-settings"
      aria-labelledby="theme-settings-title"
    >
      <SectionHeader
        id="theme-settings-title"
        title="主题设置"
        description="选择界面外观风格、主题配色与庭院背景绘卷，所有窗口实时同步生效。"
        actions={
          <Button size="sm" variant="secondary" onClick={resetAppearanceToSystemDefault}>
            恢复默认外观
          </Button>
        }
      />

      <div className="settings-group-stack">
        <Card surface="recessed" className="settings-row-block">
          <div className="settings-row-line">
            <span className="settings-row-label">外观风格</span>
            <SegmentedControl<DesignStyleId>
              ariaLabel="外观风格"
              value={appearance.style}
              onChange={selectDesignStyle}
              options={STYLE_OPTIONS.map(({ value, label }) => ({ value, label }))}
            />
          </div>
          <p className="settings-row-hint">{activeStyleMeta.summary}</p>
        </Card>

        <ShikigamiThemeGallery
          variant="compact"
          activeRecipeId={appearance.recipeId}
          activeStyle={appearance.style}
          favoriteIds={appearance.favoriteIds}
          customRecipes={appearance.customRecipes}
          onSelectRecipe={handleSelectRecipe}
          onToggleFavorite={handleToggleFavorite}
        />

        {feedback && (
          <p role="status" className="settings-status-note">
            {feedback}
          </p>
        )}

        <div className="settings-divider" />
        <OfficialBannerSettings />
      </div>
    </section>
  );
}
