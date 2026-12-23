/** @file 单枚御魂属性卡 SoulPieceCard 与 8 色令牌六维雷达图 SoulRadarChart。 */
import { Badge, Card } from "@zaiji/ui";
import { GameAssetIcon } from "../icons/GameAssetIcon.tsx";
import { EnhancePip } from "./DomainMicroBadges.tsx";

/** 单条御魂副属性键值。 */
export interface SoulSubstatItem {
  readonly label: string;
  readonly valueText: string;
  readonly highlight?: boolean;
  readonly upgrades?: number;
}

/** SoulPieceCard 组件属性。 */
export interface SoulPieceCardProps {
  readonly uid: string;
  readonly suitName: string;
  readonly slot: 1 | 2 | 3 | 4 | 5 | 6;
  readonly level: number;
  readonly mainLabel: string;
  readonly mainValue: string;
  readonly substats: readonly SoulSubstatItem[];
  readonly equippedBy?: string;
  readonly iconSrc?: string | null;
  readonly scoreText?: string;
}

/** 渲染单枚御魂主副属性、强化等级与装备归属卡。 */
export function SoulPieceCard({
  suitName,
  slot,
  level,
  mainLabel,
  mainValue,
  substats,
  equippedBy,
  iconSrc,
  scoreText,
}: SoulPieceCardProps) {
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <GameAssetIcon src={iconSrc} alt={suitName} size="md" rounded />
          <div>
            <div style={{ fontSize: "var(--z-type-group)", fontWeight: 600 }}>
              {suitName} · {slot}号
            </div>
            <div
              className="z-num"
              style={{ fontSize: 11, color: "var(--z-text-2)" }}
            >
              +{level} · {mainLabel} {mainValue}
            </div>
          </div>
        </div>
        {scoreText && <Badge tone="brand">{scoreText}</Badge>}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
        {substats.map((sub, i) => (
          <div
            key={i}
            className="z-num"
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "var(--z-type-meta)",
              color: sub.highlight
                ? "var(--z-brand-primary)"
                : "var(--z-text-2)",
              fontWeight: sub.highlight ? 600 : 400,
            }}
          >
            <span>{sub.label}</span>
            <span
              style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
            >
              {sub.upgrades !== undefined && (
                <EnhancePip count={sub.upgrades} />
              )}
              <span>{sub.valueText}</span>
            </span>
          </div>
        ))}
      </div>

      {equippedBy && (
        <div style={{ fontSize: 11, color: "var(--z-text-3)" }}>
          装备于：{equippedBy}
        </div>
      )}
    </Card>
  );
}

/** 雷达图单维轴定义（value 为 null 表示未读取，诚实断开不补 0）。 */
export interface RadarAxisPoint {
  readonly label: string;
  readonly ratio: number | null;
}

/** SoulRadarChart 组件属性。 */
export interface SoulRadarChartProps {
  readonly axes: readonly RadarAxisPoint[];
  readonly size?: number;
}

/** 渲染遵循 --z-chart-1 与诚实缺失态规范的御魂多维星盘雷达图。 */
export function SoulRadarChart({ axes, size = 200 }: SoulRadarChartProps) {
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.36;
  const n = Math.max(3, axes.length);

  const pt = (idx: number, rScale: number): readonly [number, number] => {
    const angle = (Math.PI * 2 * idx) / n - Math.PI / 2;
    return [
      cx + Math.cos(angle) * radius * rScale,
      cy + Math.sin(angle) * radius * rScale,
    ];
  };

  const validPoints = axes.flatMap((axis, idx) =>
    axis.ratio === null
      ? []
      : [pt(idx, Math.max(0, Math.min(1, axis.ratio))).join(",")],
  );

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="御魂练度多维雷达图"
    >
      {[0.33, 0.66, 1].map((ring) => (
        <polygon
          key={ring}
          points={axes.map((_, i) => pt(i, ring).join(",")).join(" ")}
          fill="none"
          stroke="var(--z-border-subtle)"
          strokeDasharray="3 3"
        />
      ))}
      {validPoints.length >= 3 && (
        <polygon
          points={validPoints.join(" ")}
          fill="var(--z-brand-soft-bg)"
          stroke="var(--z-chart-1)"
          strokeWidth={2}
        />
      )}
      {axes.map((axis, i) => {
        const [lx, ly] = pt(i, 1.18);
        return (
          <text
            key={axis.label}
            x={lx}
            y={ly}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={11}
            fill="var(--z-text-2)"
          >
            {axis.ratio === null ? `${axis.label}(未读)` : axis.label}
          </text>
        );
      })}
    </svg>
  );
}
