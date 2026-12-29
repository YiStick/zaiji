/** @file 全量组件结构化注册表出口与全局 Ctrl+K 检索索引。 */
import type { CommandSearchItem } from "@zaiji/ui";
import {
  PLAYGROUND_COMPONENT_REGISTRY,
  type ComponentRegistryEntry,
} from "./playground-registry-data.ts";
import type { PlaygroundViewId } from "./playground-routes.tsx";

export { PLAYGROUND_COMPONENT_REGISTRY, type ComponentRegistryEntry };

/** 预览站顶栏 CommandSearch (Ctrl+K) 全局可跳转检索项。 */
export const PLAYGROUND_SEARCH_ITEMS: readonly (CommandSearchItem & {
  readonly routeId: PlaygroundViewId;
})[] = [
  {
    id: "route-colors",
    title: "色彩与式神配方 (/foundations/colors)",
    subtitle: "OKLCH 双轴编译、7 品级客户端原版字色与式神画廊",
    group: "设计基础",
    badge: "路由",
    keywords: ["UR", "SP", "SSR", "SR", "品级", "OKLCH"],
    routeId: "colors",
  },
  {
    id: "route-typography",
    title: "字体与排版阶梯 (/foundations/typography)",
    subtitle:
      "5 档 SIL OFL 1.1 开源字风（霞鹜文楷 / 马善政 / 朱雀仿宋 / 霞鹜漫黑 / 等宽数字）与 12 级字阶",
    group: "设计基础",
    badge: "路由",
    keywords: ["字体", "霞鹜文楷", "马善政", "朱雀仿宋", "霞鹜漫黑", "OFL"],
    routeId: "typography",
  },
  {
    id: "route-foundations",
    title: "层级、动效与无障碍 (/foundations/elevation)",
    subtitle: "Z-Index 十层标尺、合成层动效与 8 态交互矩阵",
    group: "设计基础",
    badge: "路由",
    routeId: "foundations",
  },
  {
    id: "route-stage3d",
    title: "3D 渲染舞台与 4 档性能消耗占比 (/stage3d)",
    subtitle: "节能 14% / 均衡 32% / 超清 62% / 极致 100% 消耗占比与双实模舞台",
    group: "3D 舞台 Engine",
    badge: "路由",
    keywords: ["3D", "性能", "消耗占比", "GPU", "不知火", "晴明"],
    routeId: "stage3d",
  },
  {
    id: "route-workbench",
    title: "庭院工作台样板 (/showcase/workbench)",
    subtitle: "全量令牌与业务卡片合成的平安京庭院工作台端到端样板",
    group: "业务 Domain",
    badge: "样板",
    routeId: "workbench",
  },
  ...PLAYGROUND_COMPONENT_REGISTRY.map((entry) => ({
    id: `comp-${entry.name}`,
    title: `${entry.name} · ${entry.zh}`,
    subtitle: `${entry.pkg} · 所属分类：${entry.category}`,
    group: entry.category,
    badge: entry.pkg.replace("@zaiji/", ""),
    keywords: [entry.name, entry.zh, entry.pkg],
    routeId: entry.routeId,
  })),
];
