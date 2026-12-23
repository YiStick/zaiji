/** @file 主窗口标准漫游式引导步骤定义（支持随时跳过与键盘 ←/→/Enter/Esc）。 */
import type { TourStep } from '@zaiji/ui';

/** 应用外壳 4 步漫游导览配置。 */
export const APP_SHELL_TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'shell-sidebar',
    target: '#z-shell-sidebar',
    badge: 'STEP 01 · 23 页和风导航',
    title: '可折叠式神工具侧栏（Ctrl+B）',
    description:
      '汇集工作台、数据档案、御魂计算/整理、阵容管理与桌崽 23 项工具，支持一键折叠为 68px 图标窄轨。',
    placement: 'right',
  },
  {
    id: 'shell-topbar',
    target: '#z-shell-topbar',
    badge: 'STEP 02 · 角色胶囊与单读',
    title: '多账号秒切、主玩星标与原地更新（Ctrl+R）',
    description:
      '在 10 个角色数据页自动浮现角色切换器、星标置顶与原地重读按钮；静态工具页自动收起保持清爽。',
    placement: 'bottom',
  },
  {
    id: 'shell-main',
    target: '#z-shell-main',
    badge: 'STEP 03 · 单滚动轴工作区',
    title: '通透庭院氛围与零套娃布局',
    description:
      '采用单主滚动轴与同心圆角卡片；多开拉起或御魂计算重负载时，背景粒子与运镜会自动静默让出算力。',
    placement: 'top',
  },
];
