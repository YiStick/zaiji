/** @file 角色同步与藏品视图（/domain/account-assets）：角色胶囊、8 域同步、多号对比与藏品卡。 */
import { useState, type CSSProperties } from "react";
import {
  AccountRoleCapsule,
  AppearanceCard,
  DuelRankBadge,
  HonorBadgeCard,
  HunlingCard,
  MultiAccountCompareDialog,
  ResourceCounter,
  ScopedSyncControl,
  ShikigamiCard,
  ShikigamiRosterCard,
  SkillBadge,
  type SyncScopeId,
} from "@zaiji/game-assets";
import { Button, Card, ResponsiveGrid, SkeletonScreen } from "@zaiji/ui";
import { CompRealmSynthesisCard } from "./CompRealmSynthesisCard.tsx";

const ROW_WRAP: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 8,
};
const INIT_SCOPES: readonly SyncScopeId[] = ["profile", "souls", "resources"];

export interface CompBusinessPanelBProps {
  readonly loading?: boolean;
  readonly onOpenDrawer: () => void;
  readonly onNotify: (msg: string) => void;
}

/** 渲染角色采集同步、多角色横向对比与资产藏品卡片组。 */
export function CompBusinessPanelB({
  loading = false,
  onOpenDrawer,
  onNotify,
}: CompBusinessPanelBProps) {
  const [starred, setStarred] = useState(true);
  const [scopes, setScopes] = useState<readonly SyncScopeId[]>(INIT_SCOPES);
  const [compareOpen, setCompareOpen] = useState(false);

  return (
    <SkeletonScreen
      preset="catalog"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <Card style={{ ...ROW_WRAP, justifyContent: "space-between" }}>
        <AccountRoleCapsule
          roleName="朝月"
          serverName="相伴长情"
          starred={starred}
          readStatus="ready"
          onToggleStar={() => setStarred((v) => !v)}
          onQuickRefresh={() => onNotify("已触发单角色原地只读刷新")}
        />
        <div style={ROW_WRAP}>
          <DuelRankBadge
            tierName="大名士"
            stars={48}
            score={3180}
            iconSrc="/assets/duel-ranks/rank-9.png"
          />
          <SkillBadge levels={[5, 5, 5]} />
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setCompareOpen(true)}
          >
            打开多号横向对比框
          </Button>
        </div>
      </Card>

      <ScopedSyncControl
        selectedScopes={scopes}
        lastUpdatedText="刚刚"
        onToggleScope={(sc) =>
          setScopes((prev) =>
            prev.includes(sc) ? prev.filter((x) => x !== sc) : [...prev, sc],
          )
        }
        onTriggerSync={(list) =>
          onNotify(`开始只读同步 ${list.length} 个数据域`)
        }
      />

      <ResponsiveGrid preset="cards">
        <ShikigamiCard
          heroId="330"
          name="不知火"
          rarity="SSR"
          star={6}
          level={40}
          skillLevels={[5, 5, 5]}
          avatarSrc="/assets/shikigami/330.png"
          onClick={onOpenDrawer}
        />
        <ShikigamiRosterCard
          heroId="330"
          name="不知火"
          count={2}
          skillLevels={[5, 5, 5]}
          avatarSrc="/assets/shikigami/330.png"
          onClick={onOpenDrawer}
        />
        <ShikigamiRosterCard
          heroId="611"
          name="大天狗·高天铁羽"
          count={1}
          skillLevels={[1, 1, 1]}
          avatarSrc="/assets/shikigami/611.webp"
        />
        {(
          [
            ["神秘的符咒", 342, "张", "/assets/resources/mystery-amulet.png"],
            [
              "御灵境之钥（真实零值）",
              0,
              "把",
              "/assets/resources/totem-pass.png",
            ],
          ] as const
        ).map(([lbl, val, unit, src]) => (
          <ResourceCounter
            key={lbl}
            label={lbl}
            value={val}
            unit={unit}
            iconSrc={src}
          />
        ))}
        <ResourceCounter
          label="姿度库存"
          state="unread"
          iconSrc="/assets/resources/skin-token.png"
        />
      </ResponsiveGrid>

      <ResponsiveGrid preset="cards">
        <HunlingCard
          name="镇墓兽"
          star={5}
          boundOnmyoji="晴明"
          traits={["星之咒·极", "先机护盾"]}
          iconSrc="/assets/hunlings/100-game.png"
        />
        <AppearanceCard
          id="ap1"
          title="蝶步韶华"
          categoryLabel="典藏皮肤"
          owned
          imageSrc="/assets/pets/shiranui.png"
        />
        <HonorBadgeCard
          name="百鬼绘卷前十"
          tierLabel="印记 · 金"
          description="不知火追忆绘卷全服排名前 10 授予"
          unlocked
          iconSrc="/assets/resources/honor.png"
        />
      </ResponsiveGrid>

      <CompRealmSynthesisCard onNotify={onNotify} />

      <MultiAccountCompareDialog
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        accounts={[
          { id: "a1", name: "朝月 · 大号" },
          { id: "a2", name: "雀之羽 · 小号" },
        ]}
        rows={[
          {
            metricLabel: "散件一速",
            valuesByAccount: {
              a1: { state: "ready", value: 158.91 },
              a2: { state: "ready", value: 155.42 },
            },
          },
          {
            metricLabel: "六星太鼓",
            valuesByAccount: {
              a1: { state: "ready", value: 18 },
              a2: { state: "unread" },
            },
          },
        ]}
      />
    </SkeletonScreen>
  );
}
