/** @file 活体设计系统多级侧栏菜单、漫游步骤与页面顶头栏组件。 */
import { GameNavIcon, type GameNavIconName } from "@zaiji/game-assets";
import {
  Badge,
  Breadcrumb,
  Button,
  CommandSearch,
  CopyText,
  PageHeader,
  UiIcon,
  type NavMenuItem,
  type TourStep,
  type UiIconName,
} from "@zaiji/ui";
import { PLAYGROUND_SEARCH_ITEMS } from "./playground-registry.ts";
import type {
  PlaygroundViewId,
  PlaygroundViewMeta,
} from "./playground-routes.tsx";

const uiLeaf = (
  id: string,
  label: string,
  icon: UiIconName,
  group?: string,
): NavMenuItem<string> => ({ id, group, label, icon: <UiIcon name={icon} /> });

const gameLeaf = (
  id: string,
  label: string,
  icon: GameNavIconName,
  group?: string,
): NavMenuItem<string> => ({
  id,
  group,
  label,
  icon: <GameNavIcon name={icon} size="sm" />,
});

/** 行业标准多级侧边导航菜单配置。 */
export const PLAYGROUND_NAV_ITEMS: readonly NavMenuItem<string>[] = [
  uiLeaf("colors", "色彩与式神配方", "palette", "设计基础"),
  uiLeaf("typography", "字体与排版阶梯", "edit", "设计基础"),
  uiLeaf("foundations", "层级、动效与无障碍", "hex-node", "设计基础"),
  uiLeaf("icons", "图标与原画资产", "sparkle-up", "设计基础"),
  {
    id: "grp-components",
    group: "组件体系",
    label: "通用组件 (60)",
    badge: 7,
    icon: <UiIcon name="puzzle" />,
    children: [
      uiLeaf("comp-overview", "总览与实时调试台", "sliders"),
      uiLeaf("comp-general", "通用 General", "star"),
      uiLeaf("comp-layout", "布局 Layout", "monitor"),
      uiLeaf("comp-navigation", "导航 Navigation", "crosshair"),
      uiLeaf("comp-data-entry", "数据录入 Entry", "edit"),
      uiLeaf("comp-data-display", "数据展示 Display", "bar-chart"),
      uiLeaf("comp-feedback", "反馈浮层 Feedback", "bell"),
    ],
  },
  {
    id: "grp-domain",
    group: "组件体系",
    label: "业务组件 (27)",
    badge: 3,
    icon: <GameNavIcon name="soul-analysis" size="sm" />,
    children: [
      gameLeaf("dom-lineup-souls", "阵容与御魂求解", "soul-calculator"),
      gameLeaf("dom-account-assets", "角色同步与藏品", "assets"),
      gameLeaf("dom-tools-scenes", "桌面工具与绘卷", "multi-launch"),
    ],
  },
  gameLeaf("stage3d", "3D 渲染舞台引擎", "desktop-pet", "引擎与样板"),
  gameLeaf("workbench", "庭院工作台样板", "workbench", "引擎与样板"),
];

/** 漫游式引导步骤表。 */
export const PLAYGROUND_TOUR_STEPS: readonly TourStep[] = [
  {
    id: "step-style",
    target: "#pg-style-switcher",
    badge: "STEP 01 · 双轴主题",
    title: "切换三大风格、密度与视口断点",
    description:
      "顶栏状态自动同步至 URL 查询参数，复制链接即可复现相同主题与视口。",
  },
  {
    id: "step-route",
    target: "#pg-route-pill",
    badge: "STEP 02 · 真实深链路由",
    title: "菜单切换实时映射语义化 URL",
    description: "支持浏览器前进/后退、F5 刷新保态与一键复制当前分类深链地址。",
  },
];

export interface PlaygroundTopBarProps {
  readonly meta: PlaygroundViewMeta;
  readonly shareHref: string;
  readonly skeletonDemo: boolean;
  readonly onToggleSkeleton: () => void;
  readonly onOpenDrawer: () => void;
  readonly onOpenTour: () => void;
  readonly onNavigate: (id: PlaygroundViewId) => void;
  readonly onNotify: (msg: string) => void;
}

/** 渲染预览站页面面包屑、路由深链胶囊与快捷操作顶栏。 */
export function PlaygroundTopBar({
  meta,
  shareHref,
  skeletonDemo,
  onToggleSkeleton,
  onOpenDrawer,
  onOpenTour,
  onNavigate,
  onNotify,
}: PlaygroundTopBarProps) {
  return (
    <>
      <Breadcrumb
        items={[
          {
            id: "root",
            label: "崽记 2.0",
            onClick: () => onNavigate("comp-overview"),
          },
          { id: "group", label: meta.group },
          { id: "view", label: meta.label },
        ]}
      />
      <PageHeader
        title={meta.label}
        subtitle={meta.subtitle}
        meta={
          <>
            <Badge tone="brand">{meta.pkgTag}</Badge>
            <span id="pg-route-pill">
              <CopyText
                value={`${window.location.origin}${shareHref}`}
                displayText={meta.path}
                onCopied={() => onNotify(`已复制深链 ${meta.path}`)}
              />
            </span>
          </>
        }
        actions={
          <>
            <CommandSearch
              items={PLAYGROUND_SEARCH_ITEMS}
              enableGlobalShortcut
              triggerLabel="全局搜索…"
              onSelect={(picked) => {
                const matched = PLAYGROUND_SEARCH_ITEMS.find(
                  (x) => x.id === picked.id,
                );
                if (matched) {
                  onNavigate(matched.routeId);
                  onNotify(`已定位至 ${picked.title}`);
                }
              }}
            />
            <Button variant="secondary" size="sm" onClick={onToggleSkeleton}>
              {skeletonDemo ? "退出骨架" : "骨架预览"}
            </Button>
            <Button variant="secondary" size="sm" onClick={onOpenDrawer}>
              右侧抽屉
            </Button>
            <Button variant="primary" size="sm" onClick={onOpenTour}>
              漫游引导
            </Button>
          </>
        }
      />
    </>
  );
}
