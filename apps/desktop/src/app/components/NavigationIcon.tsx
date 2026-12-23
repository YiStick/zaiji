/** @file 委托 @zaiji/game-assets 渲染 23 枚和风页面导航图标及折叠方向箭头。 */
import type { GameNavIconName } from '@zaiji/game-assets';
import { GameNavIcon } from '@zaiji/game-assets';

const LEGACY_ICON_ALIAS = {
  growth: 'growth-group',
  reading: 'account-read',
  windows: 'multi-launch',
  analysis: 'analysis-group',
  lineups: 'lineup-group',
  tools: 'toolbox-group',
  location: 'virtual-location',
  pet: 'desktop-pet',
  book: 'fengmo',
  calculator: 'soul-calculator',
} as const satisfies Record<string, GameNavIconName>;

/** 支持 23 枚 2.0 和风页面图标、展开箭头及过渡期语义别名。 */
export type NavigationIconName = GameNavIconName | keyof typeof LEGACY_ICON_ALIAS | 'chevron';

/** NavigationIcon 的输入与交互契约。 */
interface NavigationIconProps {
  /** 功能或展开指示对应的稳定图标名称。 */
  readonly name: NavigationIconName;
}

/** 展示随当前主题文字色与暗色护晕变化的导航矢量图标。 */
export function NavigationIcon({ name }: NavigationIconProps) {
  if (name === 'chevron') {
    return (
      <svg
        className="navigation-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path d="m9 18 6-6-6-6" />
      </svg>
    );
  }
  const resolvedName: GameNavIconName = Object.hasOwn(LEGACY_ICON_ALIAS, name)
    ? LEGACY_ICON_ALIAS[name as keyof typeof LEGACY_ICON_ALIAS]
    : (name as GameNavIconName);
  return <GameNavIcon name={resolvedName} size="md" />;
}
