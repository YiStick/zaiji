/** @file 桌面工具与动态绘卷视图（/domain/tools-scenes）：多开排布画布、博主推荐、逢魔微窗与绘卷背景。 */
import { useState } from "react";
import {
  CreatorPlatformCard,
  FengmoAnswerCard,
  FengmoMiniWindow,
  MonitorLayoutCanvas,
  SceneBannerBackdrop,
  type FengmoOpacityTier,
  type SceneParticleTheme,
} from "@zaiji/game-assets";
import { Card, SegmentedControl, SkeletonScreen, SplitPane } from "@zaiji/ui";
import { CompPetFanMenuCard } from "./CompPetFanMenuCard.tsx";

export interface CompBusinessToolsCardProps {
  readonly loading?: boolean;
  readonly onNotify: (msg: string) => void;
}

/** 渲染桌崽扇形右键菜单、多屏排布、博主推荐、逢魔微窗与官网动态绘卷背景。 */
export function CompBusinessToolsCard({
  loading = false,
  onNotify,
}: CompBusinessToolsCardProps) {
  const [activeTile, setActiveTile] = useState("w1");
  const [fmOpacity, setFmOpacity] = useState<FengmoOpacityTier>("soft");
  const [copiedSingle, setCopiedSingle] = useState(false);
  const [particle, setParticle] = useState<SceneParticleTheme>("maple");

  return (
    <SkeletonScreen
      preset="utility"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <CompPetFanMenuCard onNotify={onNotify} />

      <SplitPane
        preset="56-44"
        primary={
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <MonitorLayoutCanvas
              monitorName="主显示器 DP-1"
              resolutionText="2560 × 1440 (125% DPI)"
              activeTileId={activeTile}
              onSelectTile={setActiveTile}
              tiles={[
                {
                  id: "w1",
                  label: "大号 · 朝月",
                  xPct: 2,
                  yPct: 4,
                  wPct: 47,
                  hPct: 44,
                },
                {
                  id: "w2",
                  label: "小号 · 晴明",
                  xPct: 51,
                  yPct: 4,
                  wPct: 47,
                  hPct: 44,
                },
                {
                  id: "w3",
                  label: "魂土工具人",
                  xPct: 2,
                  yPct: 52,
                  wPct: 47,
                  hPct: 44,
                },
              ]}
            />
            <CreatorPlatformCard
              authorName="平安京攻略君"
              specialty="魂王 14s / 超鬼王全梯度一图流"
              links={[
                {
                  platform: "bilibili",
                  linkKind: "direct-home",
                  onOpen: () => onNotify("直达 B 站主页"),
                },
                {
                  platform: "weibo",
                  linkKind: "site-search",
                  onOpen: () => onNotify("微博站内检索"),
                },
              ]}
            />
          </div>
        }
        secondary={
          <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <strong>FengmoMiniWindow（零毛玻璃真透明）</strong>
              <SegmentedControl
                ariaLabel="小窗不透明度档位"
                value={fmOpacity}
                onChange={setFmOpacity}
                options={[
                  { value: "opaque", label: "不透" },
                  { value: "soft", label: "轻透" },
                  { value: "airy", label: "通透" },
                ]}
              />
            </div>
            <FengmoMiniWindow
              defaultQuery="不知火"
              opacityTier={fmOpacity}
              onCopyAnswer={(ans) => onNotify(`已复制逢魔答案：${ans}`)}
              items={[
                { question: "不知火原本被称作什么歌姬？", answer: "阿离" },
                { question: "晴明的守护御灵是谁？", answer: "神龙" },
                { question: "鬼切最初属于哪个家族？", answer: "源氏" },
              ]}
            />
            <FengmoAnswerCard
              question="单卡组件 FengmoAnswerCard：大天狗吹奏的乐器是什么？"
              answer="笛子"
              copied={copiedSingle}
              onCopy={(ans) => {
                setCopiedSingle(true);
                onNotify(`单条答案卡已复制：${ans}`);
              }}
            />
          </Card>
        }
      />

      <SceneBannerBackdrop particleTheme={particle} veil="soft">
        <div
          style={{
            padding: 18,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <div>
            <strong>
              SceneBannerBackdrop（5 层官网动态绘卷背景 · 重负载自动静默）
            </strong>
            <div style={{ fontSize: 12, color: "var(--z-text-2)" }}>
              内置庭院保底绘卷 + 护目柔幕 + 四季意境粒子
            </div>
          </div>
          <SegmentedControl
            ariaLabel="绘卷粒子意境"
            value={particle}
            onChange={setParticle}
            options={[
              { value: "maple", label: "红枫" },
              { value: "sakura", label: "落樱" },
              { value: "ember", label: "流萤" },
              { value: "snow", label: "细雪" },
              { value: "none", label: "静默" },
            ]}
          />
        </div>
      </SceneBannerBackdrop>
    </SkeletonScreen>
  );
}
