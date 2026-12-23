/** @file 验证 @zaiji/game-assets 御魂轮盘、满速头尾卡、阵容与规则流组件。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  DamageBonusFields,
  GameNavIcon,
  LineupOneImageBoard,
  PresetEquipmentStrip,
  ResourceCounter,
  RuleFlowEditor,
  SoulDropWeekStrip,
  SoulPieceCard,
  SoulRadarChart,
  SoulSlotWheel,
  SpeedHeadTailCard,
  StatBoundsEditor,
} from "../src/index.ts";

describe("@zaiji/game-assets 御魂计算、整理与阵容业务组件", () => {
  it("SoulSlotWheel 六号位、SpeedHeadTailCard Top 5 锁高与 ResourceCounter 四态诚实展示", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onSelectSlot = vi.fn();

    act(() => {
      root.render(
        <div>
          <GameNavIcon name="workbench" label="工作台图标" />
          <SoulSlotWheel
            primarySuitName="神足"
            composeMode="6-piece"
            slots={[{ slot: 2, suitName: "神足", mainStat: "速度" }]}
            onSelectSlot={onSelectSlot}
          />
          <SpeedHeadTailCard
            title="散件一速"
            items={Array.from({ length: 7 }, (_, i) => ({
              uid: `u${i}`,
              suitName: "招财猫",
              slot: 2,
              speed: 16 + i * 0.25,
              equippedHero: i === 6 ? "面灵气" : undefined,
            }))}
          />
          <SpeedHeadTailCard
            title="空态满速"
            items={[]}
            potentialEmbryoCount={5}
          />
          <ResourceCounter
            label="神秘的符咒"
            state="ready"
            value={0}
            unit="张"
          />
          <ResourceCounter label="勾玉" state="unread" />
        </div>,
      );
    });

    expect(host.textContent).toContain("六件套模式");
    expect(host.textContent).toContain("+2 枚 · 展开");
    expect(host.textContent).toContain("5 枚 4 手双速潜力胚子");
    expect(host.textContent).toContain("0张");
    expect(host.textContent).toContain("未读取");

    const slot2Btn = host.querySelector(
      'button[aria-label*="2号位"]',
    ) as HTMLButtonElement;
    act(() => {
      slot2Btn.click();
    });
    expect(onSelectSlot).toHaveBeenCalledWith(2);

    act(() => root.unmount());
    host.remove();
  });

  it("挂载阵容一图流、雷达图、属性范围、掉落周历与规则流编辑器", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <div>
          <LineupOneImageBoard
            title="魂王速刷"
            members={[
              {
                id: "m1",
                name: "天照",
                rarity: "SSR",
                suitSummary: "海歌",
                speed: 128.5,
              },
            ]}
          />
          <PresetEquipmentStrip
            presetName="日常队"
            spiritName="镇墓兽"
            members={[
              { id: "m1", name: "须佐", suitSummary: "狂歌", speed: 126 },
            ]}
          />
          <SoulPieceCard
            uid="s1"
            suitName="招财猫"
            slot={2}
            level={15}
            mainLabel="速度"
            mainValue="+57"
            substats={[{ label: "速度", valueText: "+17.56", highlight: true }]}
          />
          <SoulRadarChart
            axes={[
              { label: "极速", ratio: 0.9 },
              { label: "暴伤", ratio: 0.8 },
              { label: "抵抗", ratio: null },
            ]}
          />
          <StatBoundsEditor
            bounds={[{ key: "spd", label: "速度", min: 128 }]}
            onChange={() => undefined}
          />
          <DamageBonusFields
            extraAtkPct={0}
            extraDmgPct={0}
            enemyDefense={450}
            onChange={() => undefined}
          />
          <SoulDropWeekStrip
            days={[{ weekday: 4, dayLabel: "周四", suits: ["针女", "心眼"] }]}
            activeWeekday={4}
          />
          <RuleFlowEditor
            rules={[
              {
                id: "r1",
                name: "保留双速",
                action: "keep",
                logic: "AND",
                conditions: ["速度≥2.7"],
                enabled: true,
                hitCount: 12,
              },
            ]}
          />
        </div>,
      );
    });

    expect(host.textContent).toContain("魂王速刷");
    expect(host.textContent).toContain("合并追加（默认安全）");

    act(() => root.unmount());
    host.remove();
  });
});
