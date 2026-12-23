/** @file 活体预览站视图「3D 渲染舞台与引擎」：4 档性能消耗占比矩阵 + 双实模工作台。 */
import { Suspense, lazy } from "react";
import {
  Badge,
  Card,
  ProgressBar,
  ResponsiveGrid,
  SkeletonScreen,
} from "@zaiji/ui";

const LazyStage3DWorkbench = lazy(async () => {
  const mod = await import("@zaiji/stage3d");
  const glbLoader = mod.createFetchGlbLoader({
    "shiranui-butterfly": "/assets/pets/shiranui-3d/shiranui.glb",
    "seimei-child": "/stage3d-assets/seimei/seimei-child.glb",
  });
  return {
    default: function Stage3DPlaygroundEntry({
      onNotify,
    }: {
      readonly onNotify: (msg: string) => void;
    }) {
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <strong>
                本机硬件标定 4 档 3D
                渲染矩阵与性能消耗占比（右键舞台视口可呼出桌崽扇形菜单）
              </strong>
              <Badge tone="brand">{mod.STAGE3D_HARDWARE_BASELINE}</Badge>
            </div>
            <ResponsiveGrid preset="cards">
              {mod.STAGE3D_QUALITY_TIERS.map((tier) => {
                const p = mod.STAGE3D_QUALITY_PROFILES[tier];
                const perf = mod.getStage3DPerformanceSummary(tier);
                const m = perf.metrics;
                const barTone =
                  tier === "eco"
                    ? "success"
                    : tier === "balanced"
                      ? "info"
                      : tier === "high"
                        ? "brand"
                        : "warning";
                return (
                  <Card
                    key={tier}
                    surface="recessed"
                    style={{ display: "flex", flexDirection: "column", gap: 6 }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <strong style={{ fontSize: 13 }}>{p.shortLabel}</strong>
                      <Badge
                        tone={
                          tier === "ultra"
                            ? "warning"
                            : tier === "eco"
                              ? "success"
                              : "brand"
                        }
                      >
                        {p.label}
                      </Badge>
                    </div>

                    <div
                      className="z-num"
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        fontSize: 12,
                      }}
                    >
                      <span
                        style={{ fontWeight: 700, color: "var(--z-text-1)" }}
                      >
                        性能消耗占比 {m.performanceSharePct}%
                      </span>
                      <span style={{ fontSize: 11, color: "var(--z-text-2)" }}>
                        {m.savedSharePct > 0
                          ? `较极致省 ${m.savedSharePct}%`
                          : "满血超采基准"}
                      </span>
                    </div>

                    <ProgressBar
                      value={m.performanceSharePct}
                      tone={barTone}
                      ariaLabel={`${p.shortLabel}性能消耗占比`}
                    />

                    <div
                      className="z-num"
                      style={{ fontSize: 11, color: "var(--z-text-2)" }}
                    >
                      基准占用：GPU ~{m.baselineGpuPct}% · CPU ~
                      {m.baselineCpuPct}% · {m.throughputMPixPerSec} MPix/s
                    </div>
                    <div
                      className="z-num"
                      style={{ fontSize: 11, color: "var(--z-text-3)" }}
                    >
                      {perf.breakdownText}
                    </div>
                    <div
                      className="z-num"
                      style={{ fontSize: 11, color: "var(--z-text-3)" }}
                    >
                      {p.pixelBudgetText}
                    </div>
                  </Card>
                );
              })}
            </ResponsiveGrid>
          </Card>
          <mod.Stage3DStudio loader={glbLoader} onNotify={onNotify} />
        </div>
      );
    },
  };
});

/** PlaygroundStage3DView 属性。 */
export interface PlaygroundStage3DViewProps {
  readonly loading: boolean;
  readonly onNotify: (msg: string) => void;
}

/** 渲染双内置实模（不知火 · 蝶步韶华 + 晴明 · 少时之约）五维组合舞台。 */
export function PlaygroundStage3DView({
  loading,
  onNotify,
}: PlaygroundStage3DViewProps) {
  return (
    <SkeletonScreen
      preset="studio"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <Suspense
        fallback={<SkeletonScreen preset="studio" loading delayMs={0} />}
      >
        <LazyStage3DWorkbench onNotify={onNotify} />
      </Suspense>
    </SkeletonScreen>
  );
}
