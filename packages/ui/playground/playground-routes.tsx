/** @file 活体设计系统 16 路由元数据表与导航配置统一出口。 */
import type { PageSkeletonKind } from "@zaiji/ui";

export {
  PLAYGROUND_NAV_ITEMS,
  PLAYGROUND_TOUR_STEPS,
  PlaygroundTopBar,
  type PlaygroundTopBarProps,
} from "./playground-nav.tsx";

/** 预览站全部可寻址视图标识（对齐主流组件库分类规范）。 */
export type PlaygroundViewId =
  | "colors"
  | "typography"
  | "foundations"
  | "icons"
  | "comp-overview"
  | "comp-general"
  | "comp-layout"
  | "comp-navigation"
  | "comp-data-entry"
  | "comp-data-display"
  | "comp-feedback"
  | "dom-lineup-souls"
  | "dom-account-assets"
  | "dom-tools-scenes"
  | "stage3d"
  | "workbench";

/** 单路由元数据契约。 */
export interface PlaygroundViewMeta {
  readonly path: string;
  readonly group: string;
  readonly label: string;
  readonly pkgTag: string;
  readonly subtitle: string;
  readonly skeleton: PageSkeletonKind;
}

/** 16 条语义化 URL 路由表。 */
export const PLAYGROUND_VIEW_META: Readonly<
  Record<PlaygroundViewId, PlaygroundViewMeta>
> = {
  colors: {
    path: "/foundations/colors",
    group: "设计基础",
    label: "色彩与式神配方",
    pkgTag: "@zaiji/ui",
    subtitle:
      "4 基因种子 OKLCH 实时编译、WCAG AAA ≥ 10:1 对比度护栏与式神配方画廊。",
    skeleton: "dashboard",
  },
  typography: {
    path: "/foundations/typography",
    group: "设计基础",
    label: "字体与排版阶梯",
    pkgTag: "@zaiji/ui",
    subtitle:
      "五类分层字体栈、12 级排版角色矩阵、等宽四态诚实数值与路径中间省略。",
    skeleton: "utility",
  },
  foundations: {
    path: "/foundations/elevation",
    group: "设计基础",
    label: "层级、动效与无障碍",
    pkgTag: "@zaiji/ui",
    subtitle:
      "L0–L4 高程、9 阶 Z-Index、GPU 合成层动效、8 态交互与全局快捷键。",
    skeleton: "dashboard",
  },
  icons: {
    path: "/foundations/icons",
    group: "设计基础",
    label: "图标与原画资产",
    pkgTag: "@zaiji/game-assets",
    subtitle:
      "23 页精修和风导航图标、仓库高清原版资产检索、120 功能标与 4 平台标。",
    skeleton: "catalog",
  },
  "comp-overview": {
    path: "/components/overview",
    group: "通用组件库",
    label: "组件总览与调试台",
    pkgTag: "@zaiji/ui · 82",
    subtitle: "实时 Props 交互调试台、JSX 代码生成与全量 82 组件分类索引检索。",
    skeleton: "catalog",
  },
  "comp-general": {
    path: "/components/general",
    group: "通用组件库",
    label: "通用原语 General",
    pkgTag: "@zaiji/ui · Base",
    subtitle:
      "Button、IconButton、Badge、Stamp、FilterChip、Avatar、ColorSwatch、CopyText、Kbd。",
    skeleton: "catalog",
  },
  "comp-layout": {
    path: "/components/layout",
    group: "通用组件库",
    label: "布局容器 Layout",
    pkgTag: "@zaiji/ui · Layout",
    subtitle:
      "4 类页面骨架、Card、SplitPane、ResponsiveGrid、StickyActionBar、Collapse。",
    skeleton: "studio",
  },
  "comp-navigation": {
    path: "/components/navigation",
    group: "通用组件库",
    label: "导航系统 Navigation",
    pkgTag: "@zaiji/ui · Common",
    subtitle:
      "三档响应式 Sidebar、多级 NavMenu、Breadcrumb、Tabs、SegmentedControl、Pagination。",
    skeleton: "catalog",
  },
  "comp-data-entry": {
    path: "/components/data-entry",
    group: "通用组件库",
    label: "数据录入 Data Entry",
    pkgTag: "@zaiji/ui · Base",
    subtitle:
      "Field、Input、NumberInput、ChoiceMenu、Checkbox、Switch、Slider、FileDropzone。",
    skeleton: "catalog",
  },
  "comp-data-display": {
    path: "/components/data-display",
    group: "通用组件库",
    label: "数据展示 Data Display",
    pkgTag: "@zaiji/ui · Common",
    subtitle:
      "MetricStrip、四态 KeyValueList、零抖动 DataTable、SortableList、GanttCalendar、QrCodeCard。",
    skeleton: "catalog",
  },
  "comp-feedback": {
    path: "/components/feedback",
    group: "通用组件库",
    label: "反馈与浮层 Feedback",
    pkgTag: "@zaiji/ui · Common",
    subtitle:
      "NoticeBanner、Dialog、Drawer、ConfirmPopover、ContextMenu、8 套 SkeletonScreen、Tour。",
    skeleton: "catalog",
  },
  "dom-lineup-souls": {
    path: "/domain/lineup-souls",
    group: "阴阳师业务组件",
    label: "阵容与御魂求解",
    pkgTag: "@zaiji/game-assets",
    subtitle:
      "阵容一图流看板、六号位御魂轮盘、六维雷达、满速头尾极值与积木式整理规则流。",
    skeleton: "studio",
  },
  "dom-account-assets": {
    path: "/domain/account-assets",
    group: "阴阳师业务组件",
    label: "角色同步与藏品",
    pkgTag: "@zaiji/game-assets",
    subtitle:
      "顶栏角色胶囊、8 域局部同步、多号练度比对、式神/契灵/斗技/结界卡藏品卡片。",
    skeleton: "catalog",
  },
  "dom-tools-scenes": {
    path: "/domain/tools-scenes",
    group: "阴阳师业务组件",
    label: "桌面工具与绘卷",
    pkgTag: "@zaiji/game-assets",
    subtitle:
      "多开窗口排布画布、博主平台推荐卡、独立逢魔密信悬浮查题窗与 5 层动态绘卷。",
    skeleton: "utility",
  },
  stage3d: {
    path: "/engine/stage3d",
    group: "引擎与样板",
    label: "3D 渲染舞台引擎",
    pkgTag: "@zaiji/stage3d",
    subtitle:
      "按需懒加载双分支五维 3D 实模舞台（不知火 · 蝶步韶华 + 晴明 · 少时之约）。",
    skeleton: "studio",
  },
  workbench: {
    path: "/showcase/workbench",
    group: "引擎与样板",
    label: "庭院工作台样板",
    pkgTag: "Showcase",
    subtitle:
      "综合官网动态绘卷首屏、核心 KPI 横带、日常修习进度与 8 域增量同步实景样板。",
    skeleton: "dashboard",
  },
};
