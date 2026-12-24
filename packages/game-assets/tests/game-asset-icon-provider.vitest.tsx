/** @file 回归验证 GameAssetIcon / GameNavIcon / SceneBannerBackdrop 统一经 GameAssetImageProvider 解析，且切换地址可从失败态恢复。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import {
  GameAssetIcon,
  GameAssetImageProvider,
  GameNavIcon,
  ResourceCounter,
  SceneBannerBackdrop,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/** 挂载测试节点并返回重渲染与清理句柄。 */
function mount(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return {
    host,
    rerender: (next: React.ReactNode) => act(() => root.render(next)),
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

/** 模拟宿主发布态图片组件：把逻辑 PNG 重写为内容寻址 WebP 并打标。 */
function PublishedMockImg({
  src,
  ...rest
}: React.ImgHTMLAttributes<HTMLImageElement>) {
  const mapped =
    src && src.startsWith("/assets/")
      ? `/assets/images/published-${src
          .split("/")
          .pop()
          ?.replace(/\.png$/, ".webp")}`
      : src;
  return <img data-published-img="true" {...rest} src={mapped} />;
}

describe("@zaiji/game-assets 图标与绘卷发布态图片解析回归", () => {
  it("GameAssetIcon、ResourceCounter、GameNavIcon 与 SceneBannerBackdrop 均经宿主 ImageComponent 解析", () => {
    const view = mount(
      <GameAssetImageProvider ImageComponent={PublishedMockImg}>
        <ResourceCounter
          label="金币"
          iconSrc="/assets/resources/coin.png"
          state="ready"
          value={32976708}
        />
        <GameAssetIcon src="/assets/resources/jade.png" alt="勾玉" />
        <GameNavIcon name="assets" preferAsset label="原图勾玉" />
        <SceneBannerBackdrop bannerUrl="/assets/cosmetics/banner-1.png" />
      </GameAssetImageProvider>,
    );

    const coinImg = view.host.querySelector(
      'img[alt="金币"]',
    ) as HTMLImageElement | null;
    const jadeImg = view.host.querySelector(
      'img[alt="勾玉"]',
    ) as HTMLImageElement | null;
    const navImg = view.host.querySelector(
      'img[alt="原图勾玉"]',
    ) as HTMLImageElement | null;
    const bannerImg = view.host.querySelector(
      "img.z-banner-drift",
    ) as HTMLImageElement | null;

    expect(coinImg?.getAttribute("data-published-img")).toBe("true");
    expect(coinImg?.getAttribute("src")).toBe(
      "/assets/images/published-coin.webp",
    );
    expect(jadeImg?.getAttribute("src")).toBe(
      "/assets/images/published-jade.webp",
    );
    expect(navImg?.getAttribute("data-published-img")).toBe("true");
    expect(navImg?.getAttribute("src")).toBe(
      "/assets/images/published-jade.webp",
    );
    expect(bannerImg?.getAttribute("data-published-img")).toBe("true");
    expect(bannerImg?.getAttribute("src")).toBe(
      "/assets/images/published-banner-1.webp",
    );
    view.unmount();
  });

  it("GameAssetIcon 与 GameNavIcon 破图回退后，切换为新地址能自动恢复显示", () => {
    const view = mount(
      <GameAssetImageProvider resolveSrc={(s) => `/resolved${s}`}>
        <GameAssetIcon src="/assets/resources/broken.png" alt="旧资源" />
        <GameNavIcon name="assets" preferAsset label="导航图标" />
      </GameAssetImageProvider>,
    );

    const brokenIcon = view.host.querySelector(
      'img[alt="旧资源"]',
    ) as HTMLImageElement;
    const brokenNav = view.host.querySelector(
      'img[alt="导航图标"]',
    ) as HTMLImageElement;
    expect(brokenIcon.getAttribute("src")).toBe(
      "/resolved/assets/resources/broken.png",
    );
    expect(brokenNav.getAttribute("src")).toBe(
      "/resolved/assets/resources/jade.png",
    );

    act(() => {
      brokenIcon.dispatchEvent(new Event("error"));
      brokenNav.dispatchEvent(new Event("error"));
    });
    expect(view.host.querySelector('img[alt="旧资源"]')).toBeNull();
    expect(view.host.querySelector(".z-asset-fallback")?.textContent).toBe(
      "旧资",
    );
    expect(view.host.querySelector('img[alt="导航图标"]')).toBeNull();
    expect(view.host.querySelector('svg[aria-label="导航图标"]')).toBeTruthy();

    view.rerender(
      <GameAssetImageProvider resolveSrc={(s) => `/resolved${s}`}>
        <GameAssetIcon src="/assets/resources/coin.png" alt="金币" />
        <GameNavIcon
          name="realm-card-synthesis"
          preferAsset
          label="结界卡导航"
        />
      </GameAssetImageProvider>,
    );

    const recoveredIcon = view.host.querySelector(
      'img[alt="金币"]',
    ) as HTMLImageElement | null;
    const recoveredNav = view.host.querySelector(
      'img[alt="结界卡导航"]',
    ) as HTMLImageElement | null;
    expect(recoveredIcon?.getAttribute("src")).toBe(
      "/resolved/assets/resources/coin.png",
    );
    expect(recoveredNav?.getAttribute("src")).toBe(
      "/resolved/assets/realm-cards/200031.png",
    );
    view.unmount();
  });
});
