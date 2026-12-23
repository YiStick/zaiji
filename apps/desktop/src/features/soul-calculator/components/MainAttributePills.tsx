/** @file 2/4/6 号位主属性多选胶囊组，支持一键切换不限或多项组合。 */
import { memo } from 'react';
import { Button } from '@zaiji/ui';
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
  /** 切换单号位某个主属性的选中状态。 */
  function toggleMainAttr(slot: number, attrKey: string): void {
    const current = mainAttrs[slot] ?? [];
    const next = current.includes(attrKey)
      ? current.filter((key) => key !== attrKey)
      : [...current, attrKey];
    setMainAttrs({ ...mainAttrs, [slot]: next });
  }

  return (
    <div className="sc-main-slots">
      {[2, 4, 6].map((slot) => {
        const selected = mainAttrs[slot] ?? [];
        const summary =
          mainOptions[slot]
            .filter((item) => selected.includes(item.key))
            .map((item) => item.name)
            .join(' / ') || '不限';
        return (
          <div className="sc-slot-box" key={slot} role="group" aria-label={`${slot} 号位主属性`}>
            <div className="sc-slot-head">
              <span>{slot} 号位主属性</span>
              <span className="sc-slot-summary">{summary}</span>
            </div>
            <div className="sc-pill-row">
              <Button
                size="xs"
                variant="ghost"
                shape="pill"
                className={`sc-pill-btn${selected.length === 0 ? ' active' : ''}`}
                active={selected.length === 0}
                onClick={() => setMainAttrs({ ...mainAttrs, [slot]: [] })}
              >
                不限
              </Button>
              {mainOptions[slot].map((item) => {
                const pressed = selected.includes(item.key);
                return (
                  <Button
                    key={item.key}
                    size="xs"
                    variant="ghost"
                    shape="pill"
                    className={`sc-pill-btn${pressed ? ' active' : ''}`}
                    active={pressed}
                    onClick={() => toggleMainAttr(slot, item.key)}
                  >
                    {item.name}
                  </Button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
});
