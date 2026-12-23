/** @file 活体预览站视图 8「工作台样板预览」：官网动态绘卷首屏、核心 KPI、日常修习与 8 域同步实景样板。 */
import { useState } from "react";
import {
  AccountRoleCapsule,
  FENGMO_CATALOG,
  SceneBannerBackdrop,
  type SceneParticleTheme,
} from "@zaiji/game-assets";
import { MetricStrip, SegmentedControl, SkeletonScreen } from "@zaiji/ui";
import { PlaygroundWorkbenchTasksGrid } from "./PlaygroundWorkbenchTasksGrid.tsx";

export interface PlaygroundWorkbenchViewProps {
  readonly loading: boolean;
  readonly onNotify: (msg: string) => void;
}

const WORKBENCH_METRICS = [
  {
    id: "w1",
    label: "勾玉储备",
    value: "38,420",
    deltaText: "+620 本周",
    deltaTone: "success" as const,
  },
  {
    id: "w2",
    label: "神秘的符咒",
    value: "342",
    deltaText: "可保底未收录",
    deltaTone: "brand" as const,
  },
  {
    id: "w3",
    label: "散件一速极值",
    value: "158.91",
    deltaText: "全寮第 1",
    deltaTone: "brand" as const,
  },
  {
    id: "w4",
    label: "六星御魂库存",
    value: "5,620 / 6,000",
    deltaText: "建议整理弃置",
    deltaTone: "warning" as const,
  },
];

const PARTICLE_OPTS: readonly { value: SceneParticleTheme; label: string }[] = [
  { value: "sakura", label: "落樱" },
  { value: "maple", label: "红枫" },
  { value: "ember", label: "流萤" },
  { value: "none", label: "静默" },
];

/** 渲染对齐 Wave 2 标杆页规格的工作台实景样板。 */
export function PlaygroundWorkbenchView({
  loading,
  onNotify,
}: PlaygroundWorkbenchViewProps) {
  const [particle, setParticle] = useState<SceneParticleTheme>("sakura");
  const bossName = FENGMO_CATALOG.bosses[4]?.name ?? "地震鲶";

  return (
    <SkeletonScreen
      preset="dashboard"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <SceneBannerBackdrop particleTheme={particle} veil="soft">
        <div
          style={{
            padding: 20,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: "var(--z-type-page)", fontWeight: 700 }}>
              早安，平安京庭院工作台
            </div>
            <div
              style={{ fontSize: 12, color: "var(--z-text-2)", marginTop: 4 }}
            >
              今日逢魔首领：<strong>{bossName}</strong> · 极·词条轮换已就绪
            </div>
          </div>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 8,
            }}
          >
            <AccountRoleCapsule
              roleName="朝月"
              serverName="相伴长情"
              starred
              readStatus="ready"
              onQuickRefresh={() => onNotify("已原地同步当前角色最新快照")}
            />
            <SegmentedControl
              ariaLabel="切换工作台绘卷粒子"
              value={particle}
              onChange={setParticle}
              options={PARTICLE_OPTS}
            />
          </div>
        </div>
      </SceneBannerBackdrop>

      <MetricStrip items={WORKBENCH_METRICS} />
      <PlaygroundWorkbenchTasksGrid onNotify={onNotify} />
    </SkeletonScreen>
  );
}
