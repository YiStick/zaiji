/** @file 0~14 级胚子主属性、首领固有属性与最多可中手数印章公共渲染组件。 */
import { memo } from 'react';
import type { ReactNode } from 'react';
import { stampClassName } from './analysis-format';
import type { AnalysisStampTone } from './analysis-format';

/** 胚子属性印章组入参。 */
export interface EmbryoAttrTagsProps {
  /** 主属性中文展示文案（不含「主：」前缀）。 */
  readonly mainAttrLabel: string;
  /** 首领固有属性中文展示文案（普通御魂为空）。 */
  readonly innateAttrLabel?: string | null;
  /** 理论最多可命中核心属性的手数（0~5），不传则不展示该印章。 */
  readonly maxReachableHits?: number;
  /** 最多可中手数印章语义色调（默认 `neutral`）。 */
  readonly hitsTone?: AnalysisStampTone;
  /** 可选插入在固有属性与可中手数之间的额外印章节点（如分类/杠杆徽章）。 */
  readonly extra?: ReactNode;
}

/**
 * 统一渲染胚子的「主属性」「首领固有」「最多可中 X 手」印章组，供详情抽屉、全局筛选与雷达详情共用。
 * @param props 主属性、首领固有、额外印章与可中手数配置。
 * @returns 印章片段。
 */
export const EmbryoAttrTags = memo(function EmbryoAttrTags({
  mainAttrLabel,
  innateAttrLabel,
  maxReachableHits,
  hitsTone = 'neutral',
  extra,
}: EmbryoAttrTagsProps) {
  return (
    <>
      <span className="sa-stamp">{`主：${mainAttrLabel}`}</span>
      {innateAttrLabel && (
        <span className={stampClassName('success')}>{`固有：${innateAttrLabel}`}</span>
      )}
      {extra}
      {typeof maxReachableHits === 'number' && (
        <span className={stampClassName(hitsTone, true)}>{`最多可中 ${maxReachableHits} 手`}</span>
      )}
    </>
  );
});
