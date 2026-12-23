/** @file 导航系统组件视图（/components/navigation）：侧栏、多级菜单、面包屑、页签、步进与分页。 */
import { useState } from "react";
import {
  Breadcrumb,
  Card,
  ListPagination,
  NavMenu,
  SegmentedControl,
  Sidebar,
  SkeletonScreen,
  SplitPane,
  StepTracker,
  Tabs,
  UiIcon,
  type NavMenuItem,
} from "@zaiji/ui";
import { CompFanMenuDemoCard } from "./CompFanMenuDemoCard.tsx";

const DEMO_NAV: readonly NavMenuItem[] = [
  {
    id: "n-home",
    group: "总览",
    label: "庭院工作台",
    icon: <UiIcon name="home" />,
  },
  {
    id: "n-souls",
    group: "分析",
    label: "御魂工作台",
    badge: 2,
    icon: <UiIcon name="puzzle" />,
    children: [
      { id: "n-calc", label: "多核配装求解", icon: <UiIcon name="sliders" /> },
      { id: "n-clean", label: "弃置规则流", icon: <UiIcon name="filter" /> },
    ],
  },
];

export interface CompNavigationViewProps {
  readonly loading: boolean;
  readonly onNotify: (msg: string) => void;
}

/** 渲染 Navigation 导航系统组件规范页。 */
export function CompNavigationView({
  loading,
  onNotify,
}: CompNavigationViewProps) {
  const [miniCollapsed, setMiniCollapsed] = useState(false);
  const [navActive, setNavActive] = useState("n-calc");
  const [tabVal, setTabVal] = useState("t1");
  const [segVal, setSegVal] = useState("table");
  const [stepIdx, setStepIdx] = useState(1);
  const [page, setPage] = useState(1);

  return (
    <SkeletonScreen
      preset="catalog"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <strong>
          1. Sidebar & NavMenu & NavFlyoutMenu & Breadcrumb（三档响应式侧栏 ·
          折叠浮层子菜单 · sidebar-expand）
        </strong>
        <SplitPane
          preset="sidebar-240"
          primary={
            <div
              style={{
                border: "1px solid var(--z-border-default)",
                borderRadius: "var(--z-radius-recessed)",
                overflow: "hidden",
              }}
            >
              <Sidebar
                widthMode="compact"
                brandTitle="导航沙盒"
                collapsed={miniCollapsed}
                onToggleCollapse={() => setMiniCollapsed((v) => !v)}
                activeId={navActive}
                onSelect={(id) => {
                  setNavActive(id);
                  onNotify(`切换示例导航至 ${id}`);
                }}
                items={DEMO_NAV}
              />
            </div>
          }
          secondary={
            <Card
              surface="recessed"
              style={{ display: "flex", flexDirection: "column", gap: 10 }}
            >
              <Breadcrumb
                items={[
                  {
                    id: "b1",
                    label: "崽记",
                    onClick: () => setNavActive("n-home"),
                  },
                  { id: "b2", label: "导航沙盒" },
                  { id: "b3", label: navActive },
                ]}
              />
              <NavMenu
                items={DEMO_NAV}
                activeId={navActive}
                onSelect={setNavActive}
              />
            </Card>
          }
        />
      </Card>

      <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <strong>
          2. Tabs & SegmentedControl（三风格轮廓自适应 + 左右方向键操控）
        </strong>
        <SegmentedControl
          ariaLabel="视图模式"
          value={segVal}
          onChange={setSegVal}
          options={[
            { value: "table", label: "宽表视图" },
            { value: "cards", label: "卡片网格" },
            { value: "radar", label: "六维雷达" },
          ]}
        />
        <Tabs
          value={tabVal}
          onChange={setTabVal}
          items={[
            { id: "t1", label: "配装方案", badge: 3 },
            { id: "t2", label: "副属性权重" },
          ]}
        />
        <div style={{ fontSize: 12, color: "var(--z-text-2)" }}>
          {tabVal === "t1"
            ? "随三大风格切换胶囊 / 古金底线 / 手账耳签。"
            : "支持左右方向键与 Home/End 循环焦点切换。"}
        </div>
      </Card>

      <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <strong>
          3. StepTracker & ListPagination（多步流程跟踪与等宽页码导航）
        </strong>
        <StepTracker
          currentIndex={stepIdx}
          onStepClick={setStepIdx}
          steps={[
            { id: "s1", title: "扫描进程", subtitle: "只读连接" },
            { id: "s2", title: "差量归档", subtitle: "SHA-256 校验" },
            { id: "s3", title: "多核剪枝", subtitle: "Worker 求解" },
          ]}
        />
        <ListPagination
          page={page}
          pageSize={10}
          total={86}
          onPageChange={setPage}
        />
      </Card>

      <CompFanMenuDemoCard onNotify={onNotify} />
    </SkeletonScreen>
  );
}
