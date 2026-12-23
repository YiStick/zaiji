/** @file 御魂计算器额外属性输入壳，直接复用共享 ExtraBonusPanel 展示全部 11 项额外加成。 */
import { memo } from 'react';
import { ExtraBonusPanel } from '@zaiji/game-assets';
import type { PanelBonus } from '../model/panel';

/** ExtraInputs 的输入与交互契约。 */
interface ExtraInputsProps {
  /** 已填写加成，初始为全零。 */
  readonly value: PanelBonus;
  /** 修改单项或全部归零，不因折叠而清空用户输入。 */
  readonly onChange: (value: PanelBonus) => void;
}

/**
 * 展示默认折叠的全部 11 项游戏额外属性。
 * @param props 额外属性当前值与更新回调。
 * @returns 复用共享额外属性面板的标准折叠区。
 */
export const ExtraInputs = memo(function ExtraInputs({ value, onChange }: ExtraInputsProps) {
  return <ExtraBonusPanel value={value} onChange={onChange} layout="standard" />;
});
