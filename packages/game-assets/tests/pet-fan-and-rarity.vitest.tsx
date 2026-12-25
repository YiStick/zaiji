/** @file 验证字形着色 RarityBadge 与桌崽扇形右键菜单 PetFanContextMenu 全分支。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  GAME_RARITY_STYLES,
  PetFanContextMenu,
  RarityBadge,
  type GameRarity,
  type PetFanActionId,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("@zaiji/game-assets 品级字形色与桌崽扇形菜单核验", () => {
  it("7 品级字形渐变令牌完备，RarityBadge 支持三档尺寸、中英字形与关联式神名", () => {
    const rarities = Object.keys(GAME_RARITY_STYLES) as GameRarity[];
    for (const r of rarities) {
      expect(GAME_RARITY_STYLES[r].textGradient).toContain("linear-gradient");
      expect(GAME_RARITY_STYLES[r].glyphColor).toMatch(/^#/);
      expect(GAME_RARITY_STYLES[r].darkGlyphColor).toMatch(/^#/);
    }
    expect(GAME_RARITY_STYLES.素材.isCjk).toBe(true);
    expect(GAME_RARITY_STYLES.SSR.isCjk).toBe(false);

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => {
      root.render(
        <div>
          <RarityBadge rarity="UR" size="lg" heroName="瑶音紧那罗" />
          <RarityBadge rarity="SSR" size="md" />
          <RarityBadge rarity="素材" size="sm" heroName="御行达摩" />
        </div>,
      );
    });
    const glyphs = host.querySelectorAll(".z-rarity-glyph");
    expect(glyphs).toHaveLength(3);
    expect(glyphs[0]?.getAttribute("data-cjk")).toBe("false");
    expect(glyphs[2]?.getAttribute("data-cjk")).toBe("true");
    expect(host.textContent).toContain("瑶音紧那罗");
    expect(host.textContent).toContain("御行达摩");
    act(() => root.unmount());
    host.remove();
  });

  it("PetFanContextMenu 完整覆盖和风图标统一、式神小头像、空列表兜底、多开子扇面与快捷动作", () => {
    const actions: PetFanActionId[] = [];
    const onClose = vi.fn();
    const onChar = vi.fn();
    const onPreset = vi.fn();
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    const clickLabel = (text: string): void => {
      const btn = Array.from(host.querySelectorAll("button")).find((b) =>
        b.textContent?.includes(text),
      );
      expect(btn).toBeTruthy();
      act(() => {
        btn!.click();
      });
    };

    act(() => {
      root.render(
        <PetFanContextMenu
          open
          inline
          anchorPoint={{ x: 180, y: 180 }}
          onClose={onClose}
          onSelectAction={(a) => actions.push(a)}
        />,
      );
    });
    expect(host.querySelectorAll("button.z-fan-node svg.z-icon")).toHaveLength(
      0,
    );
    expect(
      host.querySelectorAll("button.z-fan-node svg[data-pet-icon]").length,
    ).toBe(7);
    for (const label of [
      "打开工作台",
      "逢魔密信",
      "一键多开",
      "模型图鉴",
      "暂时收起",
      "退出崽记",
    ]) {
      clickLabel(label);
    }
    clickLabel("切换形象");
    clickLabel("前往图鉴下载");
    expect(actions).toEqual([
      "workbench",
      "fengmo",
      "multiLaunch",
      "gallery",
      "hide",
      "quit",
      "gallery",
    ]);

    act(() => {
      root.render(
        <PetFanContextMenu
          open
          inline
          spread="ring"
          activeCharacterName="不知火"
          anchorPoint={{ x: 180, y: 180 }}
          onClose={onClose}
          onSelectAction={(a) => actions.push(a)}
          characters={[
            {
              id: "shiranui",
              label: "蝶步韶华",
              active: true,
              avatarSrc: "/assets/shikigami/330.png",
            },
            { id: "seimei", label: "少时之约" },
          ]}
          onSelectCharacter={onChar}
          presets={[{ id: "hun11", label: "双开魂土" }]}
          onSelectPreset={onPreset}
        />,
      );
    });
    clickLabel("切换形象");
    expect(
      host.querySelector('[data-pet-avatar="true"] img')?.getAttribute("src"),
    ).toBe("/assets/shikigami/330.png");
    clickLabel("少时之约");
    expect(onChar).toHaveBeenCalledWith("seimei");

    clickLabel("一键多开");
    expect(
      host.querySelector('svg[data-pet-icon="preset-start"]'),
    ).not.toBeNull();
    clickLabel("双开魂土");
    expect(onPreset).toHaveBeenCalledWith("hun11");

    act(() => root.unmount());
    host.remove();
  });
});
