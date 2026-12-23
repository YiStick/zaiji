/** @file 式神形态的业务契约，不依赖 React 或展示组件。 */
/** 空名称表示手动填写基础面板。 */
export interface HeroSelection {
  /** 式神名称、星级、等级与觉醒形态。 */
  name: string;
  star: number;
  level: number;
  awake: 'awake' | 'unawakened' | 'none';
}
