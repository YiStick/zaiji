/** @file 工作台专属 3 步标准漫游式引导（多开快启、今日概览与日常/活动工作区）。 */
import type { TourStep } from '@zaiji/ui';
import { Tour } from '@zaiji/ui';

/** 工作台漫游步骤定义。 */
export const WORKBENCH_TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'wb-launcher',
    target: '#wb-launcher-anchor',
    badge: 'STEP 01 · 一键开荒',
    title: '多开方案下拉快启',
    description: '无需切去多开页，直接在标题栏选择已配置好的多开方案一键启动与排布窗口。',
    placement: 'bottom',
  },
  {
    id: 'wb-overview',
    target: '#wb-overview-anchor',
    badge: 'STEP 02 · 今日概览',
    title: '日常周常与活动截止速览',
    description: '实时汇总当前角色的每日/每周手账进度，以及进行中与本周日截止的活动数量。',
    placement: 'bottom',
  },
  {
    id: 'wb-workspace',
    target: '#wb-workspace-anchor',
    badge: 'STEP 03 · 手账与寄养',
    title: '角色独立手账、寄养累计与版本日历',
    description: '勾选进度按角色独立落盘保存，切换「寄养累计」与「版本活动」即可核对收益与时间轴。',
    placement: 'top',
  },
];

/** WorkbenchTour 属性。 */
export interface WorkbenchTourProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/** 渲染工作台标准漫游引导浮层。 */
export function WorkbenchTour({ open, onClose }: WorkbenchTourProps) {
  return <Tour open={open} steps={WORKBENCH_TOUR_STEPS} onClose={onClose} />;
}
