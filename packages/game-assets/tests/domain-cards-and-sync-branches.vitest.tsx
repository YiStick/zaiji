/** @file 验证 @zaiji/game-assets 原图破图回退、角色胶囊四态与局部同步分支。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  AccountRoleCapsule,
  GameAssetIcon,
  GameNavIcon,
  ScopedSyncControl,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("@zaiji/game-assets 角色胶囊与局部同步分支核验", () => {
  it("覆盖 GameAssetIcon 破图回退、AccountRoleCapsule 四态与 ScopedSyncControl 交互", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onStar = vi.fn();
    const onRefresh = vi.fn();
    const onToggleScope = vi.fn();
    const onSync = vi.fn();

    act(() => {
      root.render(
        <div>
          <GameNavIcon name="fengmo" size={20} />
          <GameAssetIcon
            src="/assets/souls/300010.png"
            alt="招财猫"
            size={32}
            rounded
            vaultHalo
            fallbackText="招财"
          />
          <AccountRoleCapsule
            roleName="朝月"
            starred
            readStatus="syncing"
            onToggleStar={onStar}
            onQuickRefresh={onRefresh}
          />
          <AccountRoleCapsule roleName="小号" readStatus="failed" />
          <AccountRoleCapsule roleName="未读号" readStatus="unloaded" />
          <ScopedSyncControl
            selectedScopes={["profile"]}
            lastUpdatedText="1 分钟前"
            onToggleScope={onToggleScope}
            onTriggerSync={onSync}
          />
        </div>,
      );
    });

    const img = host.querySelector('img[alt="招财猫"]') as HTMLImageElement;
    expect(img.className).toContain("z-game-halo");
    act(() => {
      img.dispatchEvent(new Event("error"));
    });
    expect(host.textContent).toContain("招财");

    act(() => {
      (
        host.querySelector(
          'button[aria-label="取消主玩星标"]',
        ) as HTMLButtonElement
      ).click();
      (
        host.querySelector(
          'button[aria-label="原地刷新当前角色"]',
        ) as HTMLButtonElement
      ).click();
      (
        host.querySelectorAll('input[type="checkbox"]')[1] as HTMLInputElement
      ).click();
    });
    expect(onStar).toHaveBeenCalledTimes(1);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(onToggleScope).toHaveBeenCalledWith("resources");

    const buttons = Array.from(host.querySelectorAll("button"));
    act(() => {
      buttons.find((b) => b.textContent?.includes("全量读取 8 域"))!.click();
      buttons.find((b) => b.textContent?.includes("局部刷新"))!.click();
    });
    expect(onSync).toHaveBeenCalledTimes(2);

    act(() => root.unmount());
    host.remove();
  });
});
