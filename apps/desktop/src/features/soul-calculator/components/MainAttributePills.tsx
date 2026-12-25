/** @file 2/4/6 号位主属性多选胶囊组壳，直接复用 @zaiji/game-assets 的 SoulMainAttrSelector。 */
import { memo } from 'react';
import { SoulMainAttrSelector } from '@zaiji/game-assets';
import { mainOptions } from '../model/config';

/** 主属性胶囊组输入契约。 */
interface MainAttributePillsProps {
  /** 各号位当前允许的主属性键数组。 */
  readonly mainAttrs: Record<number, string[]>;
  /** 更新主属性映射回调。 */
  readonly setMainAttrs: (value: Record<number, string[]>) => void;
}

/** 渲染 2、4、6 号位主属性多选胶囊。 */
export const MainAttributePills = memo(function MainAttributePills({
  mainAttrs,
  setMainAttrs,
}: MainAttributePillsProps) {
  return (
    <SoulMainAttrSelector
      className="sc-main-slots"
      value={mainAttrs}
      onChange={setMainAttrs}
      slotOptions={mainOptions}
    />
  );
});
