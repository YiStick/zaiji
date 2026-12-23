/** @file 博主平台推荐卡 CreatorPlatformCard 及多屏排布画布 MonitorLayoutCanvas 兼容再导出。 */
import { Card, PlatformIcon, type CreatorPlatformId } from "@zaiji/ui";

export {
  DEFAULT_MONITOR_HEIGHT,
  DEFAULT_MONITOR_WIDTH,
  MonitorLayoutCanvas,
  resolveMonitorGeometry,
  resolveTileBoxes,
} from "./MonitorLayoutCanvas.tsx";
export type {
  MonitorLayoutCanvasProps,
  MonitorWorkArea,
  ResolvedMonitorGeometry,
  ResolvedTileBox,
  WindowInsetBorders,
  WindowTileRect,
} from "./MonitorLayoutCanvas.tsx";

/** CreatorPlatformCard 攻略博主推荐卡属性（实线直达主页 / 虚线站内检索）。 */
export interface CreatorPlatformCardProps {
  readonly authorName: string;
  readonly specialty: string;
  readonly links: readonly {
    readonly platform: CreatorPlatformId;
    readonly linkKind: "direct-home" | "site-search";
    readonly onOpen: () => void;
  }[];
}

/** 渲染带 4 平台全彩图标与实/虚线链接语义的攻略创作者卡片。 */
export function CreatorPlatformCard({
  authorName,
  specialty,
  links,
}: CreatorPlatformCardProps) {
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div>
        <div style={{ fontWeight: 700 }}>{authorName}</div>
        <div style={{ fontSize: 12, color: "var(--z-text-2)" }}>
          {specialty}
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {links.map((lk) => (
          <button
            key={lk.platform}
            type="button"
            onClick={lk.onOpen}
            className="z-focusable"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 10px",
              borderRadius: "var(--z-radius-pill)",
              background: "var(--z-bg-surface)",
              color: "var(--z-text-1)",
              border: `1px ${lk.linkKind === "direct-home" ? "solid" : "dashed"} var(--z-border-strong)`,
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            <PlatformIcon platform={lk.platform} size="sm" />
            <span>{lk.linkKind === "direct-home" ? "主页" : "站内搜"}</span>
          </button>
        ))}
      </div>
    </Card>
  );
}
