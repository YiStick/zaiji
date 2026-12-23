/** @file 组件总览与调试工作台（/components/overview）：实时 Props 沙盒 + 全量分类检索索引。 */
import { useMemo, useState } from "react";
import {
  Badge,
  Card,
  FilterChip,
  FilterToolbar,
  MetricStrip,
  ResponsiveGrid,
  SearchBar,
  SkeletonScreen,
} from "@zaiji/ui";
import { PLAYGROUND_COMPONENT_REGISTRY } from "../playground-registry.ts";
import type { PlaygroundViewId } from "../playground-routes.tsx";
import { PlaygroundPropsSandbox } from "./PlaygroundPropsSandbox.tsx";

const UI_COUNT = PLAYGROUND_COMPONENT_REGISTRY.filter(
  (x) => x.pkg === "@zaiji/ui",
).length;
const DOMAIN_COUNT = PLAYGROUND_COMPONENT_REGISTRY.filter(
  (x) => x.pkg === "@zaiji/game-assets",
).length;
const STAGE3D_COUNT = PLAYGROUND_COMPONENT_REGISTRY.filter(
  (x) => x.pkg === "@zaiji/stage3d",
).length;

const CATEGORIES = [
  "全部",
  "通用 General",
  "布局 Layout",
  "导航 Navigation",
  "数据录入 Entry",
  "数据展示 Display",
  "反馈浮层 Feedback",
  "业务 Domain",
  "3D 舞台 Engine",
] as const;

export interface PlaygroundComponentsViewProps {
  readonly loading: boolean;
  readonly onNavigate: (viewId: PlaygroundViewId) => void;
  readonly onNotify: (msg: string) => void;
}

/** 渲染主流组件库规范的组件总览首页：KPI 统计、实时 Props 调试台与全局搜索卡片索引。 */
export function PlaygroundComponentsView({
  loading,
  onNavigate,
  onNotify,
}: PlaygroundComponentsViewProps) {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string>("全部");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PLAYGROUND_COMPONENT_REGISTRY.filter((item) => {
      if (cat !== "全部" && item.category !== cat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.zh.toLowerCase().includes(q) ||
        item.pkg.toLowerCase().includes(q)
      );
    });
  }, [query, cat]);

  return (
    <SkeletonScreen
      preset="catalog"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <MetricStrip
        items={[
          {
            id: "m1",
            label: "通用组件 @zaiji/ui",
            value: `${UI_COUNT} 类`,
            deltaText: "6 大标准分类",
            deltaTone: "info",
          },
          {
            id: "m2",
            label: "业务组件 @zaiji/game-assets",
            value: `${DOMAIN_COUNT} 类`,
            deltaText: "零裸色值令牌",
            deltaTone: "success",
          },
          {
            id: "m3",
            label: "3D 舞台 @zaiji/stage3d",
            value: `${STAGE3D_COUNT} 类`,
            deltaText: "4 档性能占比标定",
            deltaTone: "brand",
          },
          {
            id: "m4",
            label: "单测四项覆盖率",
            value: "≥ 95%",
            deltaText: "V8 硬门禁通过",
            deltaTone: "success",
          },
        ]}
      />

      <PlaygroundPropsSandbox onNotify={onNotify} />

      <FilterToolbar
        filters={
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {CATEGORIES.map((c) => (
              <FilterChip key={c} active={cat === c} onToggle={() => setCat(c)}>
                {c}
              </FilterChip>
            ))}
          </div>
        }
        trailing={
          <div style={{ width: 240, maxWidth: "100%" }}>
            <SearchBar
              value={query}
              onChange={setQuery}
              placeholder="检索英文组件名或中文职责…"
            />
          </div>
        }
      />

      <ResponsiveGrid preset="cards">
        {filtered.map((item) => (
          <Card
            key={item.name}
            interactive
            onClick={() => onNavigate(item.routeId)}
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 6,
              }}
            >
              <strong
                style={{ fontFamily: "var(--z-font-mono)", fontSize: 13.5 }}
              >
                {item.name}
              </strong>
              <Badge
                tone={
                  item.pkg === "@zaiji/ui"
                    ? "brand"
                    : item.pkg === "@zaiji/stage3d"
                      ? "warning"
                      : "info"
                }
              >
                {item.category.split(" ")[0]}
              </Badge>
            </div>
            <div style={{ fontSize: 12.5, color: "var(--z-text-2)" }}>
              {item.zh}
            </div>
            <div
              style={{
                fontSize: 11,
                fontFamily: "var(--z-font-mono)",
                color: "var(--z-text-3)",
              }}
            >
              {item.pkg} →
            </div>
          </Card>
        ))}
      </ResponsiveGrid>
    </SkeletonScreen>
  );
}
