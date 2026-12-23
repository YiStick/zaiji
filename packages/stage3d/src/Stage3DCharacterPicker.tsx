/** @file 双分支角色大类切换与 4 档画质控制条 Stage3DCharacterPicker。 */
import { Badge, SegmentedControl } from "@zaiji/ui";
import { Stage3DOnmyojiPicker } from "./onmyoji/Stage3DOnmyojiPicker.tsx";
import { Stage3DShikigamiPicker } from "./shikigami/Stage3DShikigamiPicker.tsx";
import {
  STAGE3D_HARDWARE_BASELINE,
  STAGE3D_QUALITY_PROFILES,
  STAGE3D_QUALITY_TIERS,
  getStage3DPerformanceSummary,
  type Stage3DQualityTier,
  type StageCharacterBundle,
} from "./types.ts";

const QUALITY_OPTIONS = STAGE3D_QUALITY_TIERS.map((tier) => ({
  value: tier,
  label: STAGE3D_QUALITY_PROFILES[tier].label,
}));

/** Stage3DCharacterPicker 组件属性。 */
export interface Stage3DCharacterPickerProps {
  readonly branch: "shikigami" | "onmyoji";
  readonly onBranchChange: (branch: "shikigami" | "onmyoji") => void;
  readonly shikigamiBundles: readonly StageCharacterBundle[];
  readonly onmyojiBundles: readonly StageCharacterBundle[];
  readonly activeHeroId: string;
  readonly onSelectHero: (heroId: string) => void;
  readonly quality: Stage3DQualityTier;
  readonly onQualityChange: (quality: Stage3DQualityTier) => void;
}

/** 渲染双分支模型切换（式神模型 / 阴阳师与英杰）、角色胶囊与画质控制条。 */
export function Stage3DCharacterPicker({
  branch,
  onBranchChange,
  shikigamiBundles,
  onmyojiBundles,
  activeHeroId,
  onSelectHero,
  quality,
  onQualityChange,
}: Stage3DCharacterPickerProps) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        paddingBottom: 10,
        borderBottom: "1px solid var(--z-border-subtle)",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700 }}>
            ① 角色模型 (Stage3DCharacterPicker)：
          </span>
          <SegmentedControl
            ariaLabel="角色模型分支切换"
            value={branch}
            onChange={onBranchChange}
            options={[
              {
                value: "shikigami",
                label: `式神模型 (${shikigamiBundles.length})`,
              },
              {
                value: "onmyoji",
                label: `阴阳师与英杰 (${onmyojiBundles.length})`,
              },
            ]}
          />
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Badge tone="neutral">{STAGE3D_HARDWARE_BASELINE}</Badge>
          <Badge
            tone={
              quality === "eco"
                ? "success"
                : quality === "ultra"
                  ? "warning"
                  : "brand"
            }
          >
            {getStage3DPerformanceSummary(quality).badgeText}
          </Badge>
          <SegmentedControl
            ariaLabel="渲染画质档位"
            value={quality}
            onChange={onQualityChange}
            options={QUALITY_OPTIONS}
          />
        </div>
      </div>

      {branch === "shikigami" ? (
        <Stage3DShikigamiPicker
          bundles={shikigamiBundles}
          activeHeroId={activeHeroId}
          onSelectHero={onSelectHero}
        />
      ) : (
        <Stage3DOnmyojiPicker
          bundles={onmyojiBundles}
          activeHeroId={activeHeroId}
          onSelectHero={onSelectHero}
        />
      )}
    </div>
  );
}
