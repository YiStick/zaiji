/** @file 将选中的配方、执行位置和次数放在一个可快速扫读的区域。 */
import type { ReactNode } from 'react';
import { SectionHeader } from '@zaiji/ui';

/** 库存首步与游戏原方案共用一个配方信息层级。 */
interface SynthesisRecipeFocusProps {
  /** 供外层区域命名的标题标识。 */
  readonly titleId: string;
  /** 连接顺序或优化建议与当前配方。 */
  readonly priority: string;
  /** 当前配方的名称。 */
  readonly title: string;
  /** 次数的业务定义，区分推荐与单条原方案。 */
  readonly countLabel: string;
  /** 现有材料可做的次数，无法核算时为空。 */
  readonly count: number | null;
  /** 材料槽和配方操作提示。 */
  readonly children: ReactNode;
}

/** 展示配方首屏。@param props 配方标题、次数及卡槽。@returns 主视图中的焦点卡片。 */
export function SynthesisRecipeFocus({
  titleId,
  priority,
  title,
  countLabel,
  count,
  children,
}: SynthesisRecipeFocusProps) {
  return (
    <div className="synthesis-focus">
      <SectionHeader
        id={titleId}
        title={title}
        eyebrow={priority}
        actions={
          count !== null && (
            <div className="synthesis-focus-count">
              <span>{countLabel}</span>
              <div>
                <strong>{count.toLocaleString('zh-CN')}</strong> 次
              </div>
            </div>
          )
        }
      />
      {children}
    </div>
  );
}
