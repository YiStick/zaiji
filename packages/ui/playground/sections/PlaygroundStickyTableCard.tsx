/** @file 布局沙盒吸底动作条与横向宽表演示卡 PlaygroundStickyTableCard。 */
import { useState } from "react";
import {
  Accordion,
  Badge,
  Button,
  Card,
  Collapse,
  PAGE_SKELETON_SPECS,
  ResponsiveGrid,
  ScrollTableBox,
  SegmentedControl,
  SplitPane,
  StickyActionBar,
} from "@zaiji/ui";

/** 渲染四大响应式页面骨架规格对比卡。 */
export function PlaygroundSkeletonSpecsCard() {
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <strong>
        1. 四大响应式页面骨架规格（PAGE_SKELETON_SPECS · 严守 L0 ≥ 区块 ≥ L2 ≥
        L1）
      </strong>
      <ResponsiveGrid preset="cards">
        {Object.entries(PAGE_SKELETON_SPECS).map(([kind, spec]) => (
          <Card key={kind} surface="recessed">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 6,
              }}
            >
              <strong>{kind}</strong>
              <Badge tone="brand">{spec.maxWidthPx}px</Badge>
            </div>
            <div
              style={{ fontSize: 11, color: "var(--z-text-2)", marginTop: 4 }}
            >
              最大宽：{spec.maxWidthPx}px · 默认密度：{spec.defaultDensity}
            </div>
          </Card>
        ))}
      </ResponsiveGrid>
    </Card>
  );
}

export interface PlaygroundStickyTableCardProps {
  readonly onNotify: (msg: string) => void;
}

/** 渲染 StickyActionBar 批量多选/草稿双场景与 ScrollTableBox 横滚宽表。 */
export function PlaygroundStickyTableCard({
  onNotify,
}: PlaygroundStickyTableCardProps) {
  const [stickyMode, setStickyMode] = useState<"bulk" | "draft">("bulk");

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <strong>
          3. StickyActionBar（批量多选 / 未保存草稿双模式）+ ScrollTableBox
          横滚宽表
        </strong>
        <SegmentedControl
          ariaLabel="切换吸底栏场景"
          value={stickyMode}
          onChange={setStickyMode}
          options={[
            { value: "bulk", label: "批量多选模式" },
            { value: "draft", label: "未保存草稿模式" },
          ]}
        />
      </div>
      <ScrollTableBox ariaLabel="横向宽表演示">
        <table className="z-table" style={{ minWidth: 680 }}>
          <thead>
            <tr>
              <th className="z-table-th">方案名称</th>
              <th className="z-table-th">套装组合</th>
              <th className="z-table-th">速度</th>
              <th className="z-table-th">暴击</th>
              <th className="z-table-th">暴伤</th>
            </tr>
          </thead>
          <tbody>
            <tr className="z-table-row">
              <td className="z-table-td">神罚照须一号机</td>
              <td className="z-table-td">狂骨 + 荒骷髅</td>
              <td className="z-table-td z-num">158.62</td>
              <td className="z-table-td z-num">100.2%</td>
              <td className="z-table-td z-num">286.8%</td>
            </tr>
          </tbody>
        </table>
      </ScrollTableBox>
      <StickyActionBar
        summary={
          stickyMode === "bulk"
            ? "已选中 12 件无速六星御魂胚子"
            : "检测到 3 项未保存的快捷键与主题配置"
        }
        actions={
          <Button
            size="sm"
            variant="primary"
            onClick={() => onNotify("已执行吸底动作条操作")}
          >
            {stickyMode === "bulk" ? "批量标记弃置" : "保存配置修改"}
          </Button>
        }
      />

      <SplitPane
        preset="56-44"
        primary={
          <Collapse
            title="4. Collapse 单面板折叠容器"
            defaultOpen
            extra="展开/收起"
          >
            遵循 L2 → L1 两层嵌套纪律，收起次级高级筛选参数保持首屏清爽。
          </Collapse>
        }
        secondary={
          <Card ornament="corner">
            <Accordion
              defaultOpenIds={["a1"]}
              items={[
                {
                  id: "a1",
                  title: "Accordion 互斥手风琴 #1",
                  content: "极简暗色风下支持挂载 1px 微芒角饰。",
                },
                {
                  id: "a2",
                  title: "Accordion 互斥手风琴 #2",
                  content: "切换展开自动收起相邻分组。",
                },
              ]}
            />
          </Card>
        }
      />
    </Card>
  );
}
