/** @file 验证 @zaiji/game-assets 御魂轮盘、六维雷达、满速展开与规则流分支。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  LineupOneImageBoard,
  MultiAccountCompareDialog,
  PresetEquipmentStrip,
  RuleFlowEditor,
  SoulPieceCard,
  SoulRadarChart,
  SoulSlotWheel,
  SpeedHeadTailCard,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("@zaiji/game-assets 轮盘、雷达、满速展开与规则流核验", () => {
  it("覆盖 SoulSlotWheel、SoulRadarChart 实多边形、SpeedHeadTail 选中展开与对比弹框关闭", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onDrawer = vi.fn();
    const onImportMode = vi.fn();
    const onToggleEnabled = vi.fn();
    const onToggleLogic = vi.fn();
    const onExport = vi.fn();
    const onCloseCompare = vi.fn();

    act(() => {
      root.render(
        <div>
          <SoulSlotWheel slots={[]} activeSlot={1} />
          <SoulSlotWheel
            primarySuitName="破势"
            composeMode="4+2"
            slots={[{ slot: 1, suitName: "破势", mainStat: "攻击" }]}
          />
          <SoulPieceCard
            uid="p1"
            suitName="狂骨"
            slot={6}
            level={15}
            mainLabel="暴伤"
            mainValue="+89%"
            equippedBy="天照"
            scoreText="99分"
            substats={[
              {
                label: "速度",
                valueText: "+16.5",
                highlight: true,
                upgrades: 4,
              },
              { label: "暴击", valueText: "+3.0%" },
            ]}
          />
          <SoulRadarChart
            axes={[
              { label: "速", ratio: 0.9 },
              { label: "暴", ratio: 0.8 },
              { label: "命", ratio: 0.7 },
              { label: "抵", ratio: null },
            ]}
          />
          <LineupOneImageBoard
            title="双空配速"
            sceneTag="斗技"
            members={[
              {
                id: "n1",
                name: "白藏主",
                rarity: "SSR",
                suitSummary: "地藏",
                speed: null,
                note: "守护",
              },
              { id: "n2", name: "不知火", suitSummary: "火灵", speed: null },
            ]}
          />
          <PresetEquipmentStrip
            presetName="满配预设"
            groupName="日常"
            spiritName="火灵"
            members={[]}
          />
          <SpeedHeadTailCard
            title="散件满速"
            onOpenDrawer={onDrawer}
            items={Array.from({ length: 7 }, (_, i) => ({
              uid: `s-${i}`,
              suitName: "招财猫",
              slot: 2,
              speed: 16 + i * 0.2,
              equippedHero: i === 6 ? "镰鼬" : undefined,
            }))}
          />
          <RuleFlowEditor
            importMode="append"
            onImportModeChange={onImportMode}
            onToggleEnabled={onToggleEnabled}
            onToggleLogic={onToggleLogic}
            onExportJson={onExport}
            rules={[
              {
                id: "r1",
                name: "保护满速",
                action: "keep",
                logic: "AND",
                conditions: ["6★"],
                enabled: true,
                hitCount: 12,
              },
              {
                id: "r2",
                name: "弃置防御",
                action: "discard",
                logic: "OR",
                conditions: ["防御"],
                enabled: false,
              },
            ]}
          />
          <MultiAccountCompareDialog
            open={false}
            onClose={onCloseCompare}
            accounts={[]}
            rows={[]}
          />
        </div>,
      );
    });

    act(() => {
      Array.from(host.querySelectorAll("button"))
        .find((b) => b.textContent?.includes("展开"))!
        .click();
    });

    act(() => {
      const btns2 = Array.from(host.querySelectorAll("button"));
      btns2.find((b) => b.textContent?.includes("+16.00"))!.click();
      btns2.find((b) => b.textContent?.includes("抽屉全览"))!.click();
      btns2.find((b) => b.textContent?.includes("覆盖替换"))!.click();
      btns2.find((b) => b.textContent?.includes("逻辑：AND"))!.click();
      btns2.find((b) => b.textContent?.includes("逻辑：OR"))!.click();
      btns2.find((b) => b.textContent?.includes("导出规则 JSON"))!.click();
      (
        host.querySelector('button[role="switch"]') as HTMLButtonElement
      ).click();
    });

    expect(host.textContent).toContain("未装备闲置");
    expect(onDrawer).toHaveBeenCalledTimes(1);
    expect(onImportMode).toHaveBeenCalledWith("replace");
    expect(onToggleLogic).toHaveBeenCalledWith("r1", "OR");
    expect(onToggleLogic).toHaveBeenCalledWith("r2", "AND");
    expect(onToggleEnabled).toHaveBeenCalledWith("r1", false);
    expect(onExport).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    host.remove();
  });
});
