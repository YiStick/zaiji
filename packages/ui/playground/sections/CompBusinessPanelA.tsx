/** @file 四层组件库 · 第四层上半卷「阵容一图流、御魂轮盘/六维星盘与规则流」。 */
import { useState } from "react";
import {
  LineupOneImageBoard,
  PresetEquipmentStrip,
  SoulPieceCard,
  SoulRadarChart,
  SoulSlotWheel,
  SpeedOrderTimeline,
  type LineupMemberSlot,
} from "@zaiji/game-assets";
import { Card, QrCodeCard, SkeletonScreen, SplitPane } from "@zaiji/ui";
import { CompBusinessRulesCard } from "./CompBusinessRulesCard.tsx";
import { CompSoulWorkbenchDemoCard } from "./CompSoulWorkbenchDemoCard.tsx";

const SAMPLE_MEMBERS: readonly LineupMemberSlot[] = [
  {
    id: "m1",
    name: "天照",
    rarity: "SSR",
    suitSummary: "隐念 + 歌伎",
    speed: 158.62,
    note: "满暴 292% 暴伤",
    avatarSrc: "/assets/shikigami/515.png",
  },
  {
    id: "m2",
    name: "须佐之男",
    rarity: "SSR",
    suitSummary: "海月 + 荒骷髅",
    speed: 156.24,
    note: "收尾刀核",
    avatarSrc: "/assets/shikigami/390.png",
  },
  {
    id: "m3",
    name: "不知火",
    rarity: "SSR",
    suitSummary: "火灵 · 生生防",
    speed: 128.4,
    note: "星火结界",
    avatarSrc: "/assets/shikigami/330.png",
  },
  {
    id: "m4",
    name: "晴明",
    suitSummary: "言灵·星 + 守",
    speed: 128.0,
    note: "镇墓兽契灵",
    avatarSrc: "/assets/roles/10.png",
  },
];

const MINI_QR: readonly (readonly boolean[])[] = [
  [true, true, false, true, true],
  [true, false, true, false, true],
  [false, true, true, true, false],
  [true, false, true, false, true],
  [true, true, false, true, true],
];

/** CompBusinessPanelA 属性。 */
export interface CompBusinessPanelAProps {
  readonly loading?: boolean;
  readonly onOpenDrawer: () => void;
  readonly onNotify: (msg: string) => void;
}

/** 渲染阵容与御魂求解相关的 12 类业务组件实例。 */
export function CompBusinessPanelA({
  loading = false,
  onOpenDrawer,
  onNotify,
}: CompBusinessPanelAProps) {
  const [slot, setSlot] = useState<1 | 2 | 3 | 4 | 5 | 6>(2);

  return (
    <SkeletonScreen
      preset="studio"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <LineupOneImageBoard
        title="神罚 14 秒照须一图流（高配）"
        sceneTag="魂王 / 神罚"
        members={SAMPLE_MEMBERS}
        qrSlot={
          <QrCodeCard
            title="扫码导入"
            matrix={MINI_QR}
            payloadText="zaiji://lineup/shenfa-14s"
            qrSizePx={88}
          />
        }
      />

      <PresetEquipmentStrip
        presetName="周一魂王速刷队"
        groupName="日常副本"
        spiritName="镇墓兽 · 5★"
        members={SAMPLE_MEMBERS}
      />

      <Card style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <strong>SpeedOrderTimeline（阵容行动出手配速轴）</strong>
        <SpeedOrderTimeline members={SAMPLE_MEMBERS} />
      </Card>

      <SplitPane
        preset="42-58"
        primary={
          <Card
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
              alignItems: "center",
            }}
          >
            <strong>SoulSlotWheel（原版左 1→2→3 / 右下而上 4→5→6）</strong>
            <SoulSlotWheel
              activeSlot={slot}
              onSelectSlot={setSlot}
              primarySuitName="招财猫"
              composeMode="4+2"
              slots={[
                { slot: 1, suitName: "招财猫", mainStat: "攻击" },
                { slot: 2, suitName: "招财猫", mainStat: "速度+57" },
                { slot: 3, suitName: "招财猫", mainStat: "防御" },
                { slot: 4, suitName: "招财猫", mainStat: "抵抗" },
                { slot: 5, suitName: "蚌精", mainStat: "生命" },
                { slot: 6, suitName: "蚌精", mainStat: "暴击" },
              ]}
            />
          </Card>
        }
        secondary={
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <SoulPieceCard
              uid="soul-984"
              suitName="招财猫"
              slot={slot}
              level={15}
              mainLabel="速度"
              mainValue="+57"
              scoreText="98.4 分 · 传家宝"
              equippedBy="镰鼬"
              iconSrc="/assets/souls/300010.png"
              substats={[
                {
                  label: "速度",
                  valueText: "+17.56",
                  highlight: true,
                  upgrades: 5,
                },
                { label: "效果抵抗", valueText: "+11.2%", upgrades: 2 },
                { label: "暴击", valueText: "+3.1%", upgrades: 0 },
                { label: "生命加成", valueText: "+2.9%", upgrades: 0 },
              ]}
            />
            <Card
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-around",
              }}
            >
              <SoulRadarChart
                size={168}
                axes={[
                  { label: "速度", ratio: 0.96 },
                  { label: "暴伤", ratio: 0.88 },
                  { label: "命中", ratio: 0.72 },
                  { label: "抵抗", ratio: 0.79 },
                  { label: "输出", ratio: 0.91 },
                  { label: "未读项", ratio: null },
                ]}
              />
            </Card>
          </div>
        }
      />

      <CompSoulWorkbenchDemoCard onNotify={onNotify} />
      <CompBusinessRulesCard onOpenDrawer={onOpenDrawer} onNotify={onNotify} />
    </SkeletonScreen>
  );
}
