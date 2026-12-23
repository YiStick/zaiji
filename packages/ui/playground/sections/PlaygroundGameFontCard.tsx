/** @file 阴阳师游戏客户端字体风格（中英双语混排与品级纹章字栈）检视卡。 */
import { RarityBadge } from "@zaiji/game-assets";
import { Badge, Card, FONT_FAMILY_TOKENS, SplitPane } from "@zaiji/ui";

/** 渲染阴阳师客户端中英古风字栈与品级纹章字形实景对比卡。 */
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
          5. 阴阳师游戏客户端原版双字体（uifont.ttf 北魏楷书 + uifont2.ttf
          田氏颜体）
        </strong>
        <Badge tone="brand">客户端原版 TTF 直载</Badge>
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
              直接内置客户端主 UI 字体「方正北魏楷书_GBK
              (font/uifont.ttf)」与标题礼仪书法体「田氏颜体大字库
              (font/uifont2.ttf)」；切换顶部「阴阳师原风」可全站应用。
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
