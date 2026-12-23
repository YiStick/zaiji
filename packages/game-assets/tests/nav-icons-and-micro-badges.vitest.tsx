/** @file 验证全量 23 枚和风导航图标、品级/强化微标与逢魔悬浮小窗交互。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  CreatorPlatformCard,
  EnhancePip,
  FengmoMiniWindow,
  GAME_NAV_ICON_NAMES,
  GameNavIcon,
  MonitorLayoutCanvas,
  RarityBadge,
  SkillBadge,
} from "../src/index.ts";

describe("@zaiji/game-assets 23 页和风图标、领域微标与逢魔小窗核验", () => {
  it("23 枚导航图标完整渲染多图层 SVG，preferAsset 加载失败自动回退彩色 SVG", () => {
    expect(GAME_NAV_ICON_NAMES).toHaveLength(23);
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <div>
          {GAME_NAV_ICON_NAMES.map((name) => (
            <GameNavIcon key={name} name={name} label={`图标-${name}`} />
          ))}
          <GameNavIcon name="assets" preferAsset label="原图勾玉" />
        </div>,
      );
    });

    expect(host.querySelectorAll("svg").length).toBe(23);
    const assetImg = host.querySelector(
      'img[alt="原图勾玉"]',
    ) as HTMLImageElement | null;
    expect(assetImg).not.toBeNull();
    act(() => {
      assetImg!.dispatchEvent(new Event("error"));
    });
    expect(host.querySelectorAll("svg").length).toBe(24);

    act(() => root.unmount());
    host.remove();
  });

  it("RarityBadge / SkillBadge / EnhancePip / FengmoMiniWindow / MonitorLayoutCanvas 交互", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onCopy = vi.fn();
    const onSelectTile = vi.fn();
    const onOpenCreator = vi.fn();

    act(() => {
      root.render(
        <div>
          <RarityBadge rarity="UR" />
          <SkillBadge levels={[5, 5, 5]} />
          <SkillBadge levels={[1, 4, 5]} />
          <EnhancePip count={4} />
          <FengmoMiniWindow
            defaultQuery="不知火"
            opacityTier="soft"
            onCopyAnswer={onCopy}
            items={[
              { question: "不知火原本被称作什么歌姬？", answer: "阿离" },
              { question: "晴明的守护御灵是谁？", answer: "神龙" },
            ]}
          />
          <MonitorLayoutCanvas
            monitorName="DP-1"
            resolutionText="2560x1440"
            activeTileId="w1"
            onSelectTile={onSelectTile}
            tiles={[
              { id: "w1", label: "大号", xPct: 0, yPct: 0, wPct: 50, hPct: 50 },
            ]}
          />
          <CreatorPlatformCard
            authorName="攻略君"
            specialty="魂王"
            links={[
              {
                platform: "bilibili",
                linkKind: "direct-home",
                onOpen: onOpenCreator,
              },
            ]}
          />
        </div>,
      );
    });

    expect(host.textContent).toContain("UR");
    expect(host.textContent).toContain("技能 5-5-5");
    expect(host.querySelector('[aria-label="强化命中 4 次"]')).toBeTruthy();

    const answerBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("阿离"),
    );
    expect(answerBtn).toBeTruthy();
    act(() => {
      answerBtn!.click();
    });
    expect(onCopy).toHaveBeenCalledWith("阿离");
    expect(host.textContent).toContain("阿离 ✓");

    const tileBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent === "大号",
    );
    const linkBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("主页"),
    );
    act(() => {
      tileBtn!.click();
      linkBtn!.click();
    });
    expect(onSelectTile).toHaveBeenCalledWith("w1");
    expect(onOpenCreator).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    host.remove();
  });
});
