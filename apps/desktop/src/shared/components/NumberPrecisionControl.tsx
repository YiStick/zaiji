/** @file 共用的小数显示设置，御魂列表与计算页直接复用并即时同步。 */
import { ChoiceMenu } from '@zaiji/ui';
import type { ChoiceOption } from '@zaiji/ui';
import { useNumberFormat } from '../hooks/useNumberFormat';
import { maximumNumberDigits } from '../number-format';
import '../styles/number-precision.css';

/** 可选小数位选项（0 到最大支持位数），静态生成避免渲染期重复分配。 */
const PRECISION_OPTIONS: readonly ChoiceOption<string>[] = Array.from(
  { length: maximumNumberDigits + 1 },
  (_, value) => ({ value: String(value), label: `${value} 位` }),
);

/** 显示小数位选择器。@returns 保存到本机的精度设置控件。 */
export function NumberPrecisionControl() {
  /** digits 为当前上限，setDigits 同时通知其他已挂载页面。 */
  const { digits, setDigits } = useNumberFormat();
  return (
    <span className="number-precision" title="仅影响数值显示，自动去掉末尾零，不改变计算精度。">
      <span>最大小数位</span>
      <ChoiceMenu
        ariaLabel="最大小数位"
        size="sm"
        className="number-precision-menu"
        value={String(digits)}
        options={PRECISION_OPTIONS}
        onChange={(next) => setDigits(Number(next))}
      />
    </span>
  );
}
