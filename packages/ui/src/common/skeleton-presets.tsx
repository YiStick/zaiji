/** @file SkeletonScreen 8 套全页与区块 1:1 空间同构预设骨架渲染器。 */
import type { ReactNode } from "react";
import { Card } from "../base/Card.tsx";
import { Skeleton } from "../base/Skeleton.tsx";
import { ResponsiveGrid } from "../layout/ResponsiveGrid.tsx";
import { SplitPane } from "../layout/SplitPane.tsx";

/** 4 套全页同构预设 + 4 套局部区块预设标识。 */
export type SkeletonPreset =
  | "dashboard"
  | "catalog"
  | "studio"
  | "utility"
  | "metric-strip"
  | "card-grid"
  | "data-table"
  | "detail-drawer";

/** 根据预设类型渲染 1:1 空间同构骨架树。 */
export function renderSkeletonPresetBody(
  preset: SkeletonPreset,
  count: number,
  staticMode: boolean,
): ReactNode {
  const items = Array.from({ length: Math.max(1, count) });
  if (preset === "metric-strip") {
    return (
      <ResponsiveGrid preset="cards">
        {items.map((_, i) => (
          <Card key={i}>
            <Skeleton
              variant="line"
              textRole="meta"
              width="46%"
              staticMode={staticMode}
            />
            <Skeleton
              variant="line"
              textRole="kpi"
              width="68%"
              staticMode={staticMode}
              style={{ marginTop: 8 }}
            />
          </Card>
        ))}
      </ResponsiveGrid>
    );
  }
  if (preset === "data-table") {
    return (
      <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <Skeleton variant="rect" height={34} staticMode={staticMode} />
        {items.map((_, i) => (
          <Skeleton
            key={i}
            variant="line"
            textRole="data"
            height={28}
            staticMode={staticMode}
          />
        ))}
      </Card>
    );
  }
  if (preset === "detail-drawer" || preset === "utility") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Card>
          <Skeleton
            variant="line"
            textRole="section"
            width="40%"
            staticMode={staticMode}
          />
          <Skeleton
            variant="line"
            textRole="body"
            width="85%"
            staticMode={staticMode}
            style={{ marginTop: 10 }}
          />
          <Skeleton
            variant="rect"
            height={88}
            staticMode={staticMode}
            style={{ marginTop: 12 }}
          />
        </Card>
      </div>
    );
  }
  if (preset === "studio") {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "var(--z-gap-section)",
        }}
      >
        <Skeleton variant="rect" height={52} staticMode={staticMode} />
        <SplitPane
          preset="42-58"
          primary={
            <Skeleton variant="rect" height={220} staticMode={staticMode} />
          }
          secondary={
            <Skeleton variant="rect" height={220} staticMode={staticMode} />
          }
        />
      </div>
    );
  }
  if (preset === "dashboard") {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "var(--z-gap-section)",
        }}
      >
        {renderSkeletonPresetBody("metric-strip", 4, staticMode)}
        <ResponsiveGrid preset="two-col">
          <Skeleton variant="rect" height={180} staticMode={staticMode} />
          <Skeleton variant="rect" height={180} staticMode={staticMode} />
        </ResponsiveGrid>
      </div>
    );
  }
  const grid = (
    <ResponsiveGrid preset="cards">
      {items.map((_, i) => (
        <Card key={i}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Skeleton variant="circle" width={40} staticMode={staticMode} />
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <Skeleton
                variant="line"
                textRole="card"
                width="65%"
                staticMode={staticMode}
              />
              <Skeleton
                variant="line"
                textRole="meta"
                width="45%"
                staticMode={staticMode}
              />
            </div>
          </div>
          <Skeleton
            variant="rect"
            height={56}
            staticMode={staticMode}
            style={{ marginTop: 12 }}
          />
        </Card>
      ))}
    </ResponsiveGrid>
  );
  return preset === "catalog" ? (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "var(--z-gap-section)",
      }}
    >
      <Skeleton variant="rect" height={48} staticMode={staticMode} />
      {grid}
    </div>
  ) : (
    grid
  );
}
