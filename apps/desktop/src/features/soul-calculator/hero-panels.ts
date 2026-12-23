/** @file 对外公开官网式神六星满级基准面板与基础面板计算函数，供御魂分析等模块只读复用。 */
export { heroReferences, loadHeroPanel, referencePanel } from './model/hero-reference';
export { calculatePanel, emptyBonus } from './model/panel';
export { setBonus } from './model/set-bonus';
export type { HeroReference, PanelValues } from './hero-panels/panel-data';
export type { PanelBonus, PanelStats } from './model/panel';
