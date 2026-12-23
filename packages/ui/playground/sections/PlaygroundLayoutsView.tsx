/** @file 活体预览站视图 5「页面布局与密度」：4 类页面骨架、6 大布局原语沙盒与多级侧栏面包屑联动。 */
import { useState } from "react";
import { GameNavIcon, type GameNavIconName } from "@zaiji/game-assets";
import {
  Breadcrumb,
  Button,
  Card,
  FilterToolbar,
  NavMenu,
  PageHeader,
  ResponsiveGrid,
  SegmentedControl,
  SkeletonScreen,
  SplitPane,
  type NavMenuItem,
} from "@zaiji/ui";
import {
  PlaygroundSkeletonSpecsCard,
  PlaygroundStickyTableCard,
} from "./PlaygroundStickyTableCard.tsx";

export interface PlaygroundLayoutsViewProps {
  readonly loading: boolean;
  readonly onNotify: (msg: string) => void;
}

const mkNav = (
  id: GameNavIconName,
  label: string,
  children?: readonly NavMenuItem[],
): NavMenuItem => ({
  id,
  label,
  icon: <GameNavIcon name={id} size="sm" />,
  children,
});

const MULTI_NAV_DEMO: readonly NavMenuItem[] = [
  mkNav("workbench", "工作台"),
  mkNav("analysis-group", "数据分析", [
    mkNav("soul-calculator", "御魂计算"),
    mkNav("soul-discard", "御魂整理"),
  ]),
  mkNav("lineup-group", "阵容管理", [
    mkNav("lineup-recommendations", "阵容推荐"),
    mkNav("lineup-configurations", "阵容配置"),
  ]),
];

/** 渲染 4 类页面骨架规格、6 大标准化布局原语交互沙盒与多级菜单面包屑演示。 */
export function PlaygroundLayoutsView({
  loading,
  onNotify,
}: PlaygroundLayoutsViewProps) {
  const [hdrVariant, setHdrVariant] = useState<
    "integrated" | "compact" | "studio-bar"
  >("integrated");
  const [splitPreset, setSplitPreset] = useState<
    "42-58" | "56-44" | "sidebar-240"
  >("42-58");
  const [gridPreset, setGridPreset] = useState<
    "cards" | "cards-wide" | "two-col" | "dense"
  >("cards");
  const [demoRoute, setDemoRoute] = useState("soul-calculator");

  return (
    <SkeletonScreen
      preset="studio"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <PlaygroundSkeletonSpecsCard />

      <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <strong>
            2. 六大标准化布局原语交互沙盒（PageHeader / FilterToolbar /
            SplitPane / ResponsiveGrid）
          </strong>
          <SegmentedControl
            ariaLabel="切换 PageHeader 变体"
            value={hdrVariant}
            onChange={setHdrVariant}
            options={[
              { value: "integrated", label: "integrated" },
              { value: "compact", label: "compact" },
              { value: "studio-bar", label: "studio-bar (52px)" },
            ]}
          />
        </div>
        <PageHeader
          variant={hdrVariant}
          title="配装求解工作台样板头"
          subtitle="studio-bar 变体自动折叠副标题锁定 52px 高度"
          actions={
            <Button
              size="sm"
              variant="primary"
              onClick={() => onNotify("已触发页头主动作")}
            >
              开始计算
            </Button>
          }
        />
        <FilterToolbar
          filters={
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <SegmentedControl
                ariaLabel="切换分栏比例"
                value={splitPreset}
                onChange={setSplitPreset}
                options={[
                  { value: "42-58", label: "42 / 58" },
                  { value: "56-44", label: "56 / 44" },
                  { value: "sidebar-240", label: "240px + 自适应" },
                ]}
              />
              <SegmentedControl
                ariaLabel="切换网格预设"
                value={gridPreset}
                onChange={setGridPreset}
                options={[
                  { value: "cards", label: "cards (4列)" },
                  { value: "cards-wide", label: "cards-wide (3列)" },
                  { value: "two-col", label: "two-col (2列)" },
                  { value: "dense", label: "dense" },
                ]}
              />
            </div>
          }
          hasActiveFilters
          onReset={() => onNotify("已重置筛选条条件")}
        />
        <SplitPane
          preset={splitPreset}
          primary={
            <Card
              surface="recessed"
              style={{ display: "flex", flexDirection: "column", gap: 8 }}
            >
              <strong>多级 NavMenu 与 Breadcrumb 同步</strong>
              <Breadcrumb
                items={[
                  {
                    id: "home",
                    label: "崽记",
                    onClick: () => setDemoRoute("workbench"),
                  },
                  { id: "cur", label: demoRoute },
                ]}
              />
              <NavMenu
                items={MULTI_NAV_DEMO}
                activeId={demoRoute}
                onSelect={setDemoRoute}
              />
            </Card>
          }
          secondary={
            <ResponsiveGrid preset={gridPreset}>
              {[1, 2, 3, 4].map((n) => (
                <Card key={n} surface="recessed">
                  响应式网格单元 #{n}
                </Card>
              ))}
            </ResponsiveGrid>
          }
        />
      </Card>

      <PlaygroundStickyTableCard onNotify={onNotify} />
    </SkeletonScreen>
  );
}
