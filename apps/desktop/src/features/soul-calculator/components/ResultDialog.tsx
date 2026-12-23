/** @file 结果弹框始终按完成时的账号、式神与目标解释缓存。 */
import type { CachedCalculation } from '../model/result-cache';
import { CalculatorDialog } from './CalculatorDialog';
import { CalculatorResult } from './CalculatorResult';

/** 上次结果与当前条件的关系。 */
interface ResultDialogProps {
  /** 完整缓存。 */
  value: CachedCalculation;
  /** 表单是否已改变、是否落盘成功及关闭操作。 */
  changed: boolean;
  persisted: boolean;
  onClose: () => void;
}
/** 展示上次结果。@param props 缓存及关闭操作。@returns 结果模态。 */
export function ResultDialog({ value, changed, persisted, onClose }: ResultDialogProps) {
  return (
    <CalculatorDialog title="御魂计算结果" wide onClose={onClose}>
      <div className="calculator-result-context">
        <strong>
          {value.accountLabel} · {value.heroLabel}
        </strong>
        <p>计算时间：{new Date(value.computedAt).toLocaleString('zh-CN')}</p>
        <p>
          {changed
            ? '当前条件已修改，下面仍是上次计算结果；重新计算完成后才会替换。'
            : '结果对应上次完成计算时的条件。关闭弹框、切换页面不会清除。'}
        </p>
        {!persisted && <p role="status">本地存储不可用，本次结果在当前会话中保留。</p>}
        <details>
          <summary>查看本次计算条件</summary>
          <ul>
            {value.conditions.map((condition, index) => (
              <li key={index}>{condition}</li>
            ))}
          </ul>
        </details>
      </div>
      <CalculatorResult outcome={value.outcome} metric={value.metric} />
    </CalculatorDialog>
  );
}
