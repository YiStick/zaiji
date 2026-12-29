/** @file 开源和风楷韵与品级书法纹章字栈（SIL OFL 1.1 WOFF2 子集）检视卡。 */
import { RarityBadge } from "@zaiji/game-assets";
import { Badge, Card, FONT_FAMILY_TOKENS, SplitPane } from "@zaiji/ui";

/** 渲染 SIL OFL 1.1 开源和风楷韵与品级书法纹章字栈实景对比卡。 */
export function PlaygroundGameFontCard() {
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <strong>
          5. 开源和风楷韵与书法纹章字栈（霞鹜文楷 Screen + 马善政毛笔楷书）
        </strong>
        <Badge tone="brand">SIL OFL 1.1 WOFF2 子集</Badge>
      </div>

      <SplitPane
        preset="56-44"
        primary={
          <div
            className="z-font-game"
            style={{
              padding: 12,
              borderRadius: "var(--z-radius-recessed)",
              background: "var(--z-bg-recessed)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.3 }}>
              平安京百鬼绘卷 · Onmyoji Heian Scroll
            </div>
            <div style={{ fontSize: 15, color: "var(--z-text-2)" }}>
              春樱夏荷，秋枫冬雪 · Shiranui &amp; Seimei Courtyard Chronicles
            </div>
            <div style={{ fontSize: 12, color: "var(--z-text-3)" }}>
              内置 SIL OFL 1.1 开源 WOFF2 子集字库：正文「霞鹜文楷 Screen」与
              品级书法「马善政毛笔楷书」，同时提供「朱雀仿宋」「霞鹜漫黑」与
              「极客等宽」五档字风即时切换。
            </div>
          </div>
        }
        secondary={
          <div
            style={{
              padding: 12,
              borderRadius: "var(--z-radius-recessed)",
              background: "var(--z-bg-recessed)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 12,
                alignItems: "baseline",
              }}
            >
              <RarityBadge rarity="UR" size="lg" heroName="妖刀姬" />
              <RarityBadge rarity="SP" size="lg" heroName="茨木" />
              <RarityBadge rarity="SSR" size="lg" heroName="不知火" />
            </div>
            <div
              style={{
                fontSize: 11,
                color: "var(--z-text-3)",
                wordBreak: "break-all",
              }}
            >
              栈定义：{FONT_FAMILY_TOKENS.game}
            </div>
          </div>
        }
      />
    </Card>
  );
}
