/** @file 阴阳师 7 品级专属字体色（Domain Colors）与客户端字风联动检视卡。 */
import {
  GAME_RARITY_STYLES,
  RarityBadge,
  type GameRarity,
} from "@zaiji/game-assets";
import { Card, type DesignStyleId } from "@zaiji/ui";

const RARITIES = Object.keys(GAME_RARITY_STYLES) as readonly GameRarity[];

export interface PlaygroundRarityTypographyCardProps {
  readonly style: DesignStyleId;
}

/** 渲染色彩着于字形（零实心底块）的 7 档品级美术字与中英式神名排版检视卡。 */
export function PlaygroundRarityTypographyCard({
  style,
}: PlaygroundRarityTypographyCardProps) {
  const isDark = style === "obsidian";
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div>
        <strong>
          4. 阴阳师 7 品级专属字体色（客户端原版贴图实测流光 · 无底块）
        </strong>
        <div style={{ fontSize: 11, color: "var(--z-text-2)", marginTop: 2 }}>
          由客户端 pickcard / ghost_common 原版纹章逐行实测：上深饱和 → 下亮高光
          + 四向深墨描边，搭配 SIL OFL 1.1 开源马善政毛笔楷书与霞鹜文楷 Screen
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {RARITIES.map((rar) => {
          const meta = GAME_RARITY_STYLES[rar];
          const fgHex = isDark ? meta.darkGlyphColor : meta.glyphColor;
          return (
            <div
              key={rar}
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "baseline",
                justifyContent: "space-between",
                gap: 8,
                padding: "4px 8px",
                borderRadius: "var(--z-radius-recessed)",
                background: "var(--z-bg-recessed)",
              }}
            >
              <RarityBadge rarity={rar} size="lg" heroName={meta.sampleHero} />
              <span
                className="z-num"
                style={{ fontSize: 11, color: "var(--z-text-3)" }}
              >
                {meta.title} · {fgHex}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
