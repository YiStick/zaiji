/** @file 验证图片解耦提供器、角色头像白名单与式神头像占位降级。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import {
  AccountRoleAvatar,
  GameAssetImageProvider,
  GameAssetImg,
  ShikigamiAvatar,
  extractRoleInitial,
  resolveSafeRoleAvatarUrl,
  resolveSafeRoleFrameUrl,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/** 挂载测试节点并返回清理函数。 */
function mount(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return {
    host,
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

describe("@zaiji/game-assets 图片提供器与头像组件", () => {
  it("GameAssetImageProvider 支持默认 img、family 拼装、resolveSrc 与自定义 ImageComponent", () => {
    const CustomImg = (props: React.ImgHTMLAttributes<HTMLImageElement>) => (
      <img data-custom="true" {...props} />
    );
    const view = mount(
      <div>
        <GameAssetImg family="souls" src="300010.png" alt="默认图" />
        <GameAssetImg
          family="souls"
          src="/assets/souls/300010.png"
          alt="绝对图"
        />
        <GameAssetImg src={undefined} alt="空地址" />
        <GameAssetImageProvider resolveSrc={(s) => `/cdn${s}`}>
          <GameAssetImg family="souls" src="300010.png" alt="解析图" />
        </GameAssetImageProvider>
        <GameAssetImageProvider ImageComponent={CustomImg}>
          <GameAssetImg src="/assets/hero.png" alt="注入图" />
        </GameAssetImageProvider>
      </div>,
    );

    const imgs = Array.from(view.host.querySelectorAll("img"));
    expect(imgs[0]?.getAttribute("src")).toBe("/assets/souls/300010.png");
    expect(imgs[1]?.getAttribute("src")).toBe("/assets/souls/300010.png");
    expect(imgs[2]?.getAttribute("src")).toBeNull();
    expect(imgs[3]?.getAttribute("src")).toBe("/cdn/assets/souls/300010.png");
    expect(imgs[4]?.getAttribute("data-custom")).toBe("true");
    view.unmount();
  });

  it("白名单校验与 AccountRoleAvatar / ShikigamiAvatar 加载降级分支", () => {
    const sha64 = "a".repeat(64);
    expect(extractRoleInitial("  晴明")).toBe("晴");
    expect(extractRoleInitial("")).toBe("阴");
    expect(extractRoleInitial(null)).toBe("阴");
    expect(resolveSafeRoleAvatarUrl("/assets/a/b.png")).toBe("/assets/a/b.png");
    expect(
      resolveSafeRoleAvatarUrl(`http://avatar.localhost/${sha64}.webp`),
    ).toBe(`http://avatar.localhost/${sha64}.webp`);
    expect(resolveSafeRoleAvatarUrl("https://evil.com/x.png")).toBeNull();
    expect(resolveSafeRoleAvatarUrl("   ")).toBeNull();
    expect(resolveSafeRoleAvatarUrl(null)).toBeNull();
    expect(resolveSafeRoleFrameUrl("/assets/cosmetics/frame-1.png")).toBe(
      "/assets/cosmetics/frame-1.png",
    );
    expect(
      resolveSafeRoleFrameUrl(`http://avatar.localhost/${sha64}.png`),
    ).toBeNull();
    expect(resolveSafeRoleFrameUrl(undefined)).toBeNull();

    const view = mount(
      <div>
        <AccountRoleAvatar
          name="源博雅"
          avatarUrl="/assets/avatar.png"
          frameUrl="/assets/frame.png"
          size="lg"
          className="extra"
        />
        <AccountRoleAvatar
          name="小号"
          avatarUrl="/assets/a.png"
          frameUrl="/assets/f.png"
          size="sm"
        />
        <ShikigamiAvatar name="天照" src="/assets/hero.png" />
        <ShikigamiAvatar name="空式神" src={null} />
      </div>,
    );

    const avatarImg = view.host.querySelector(
      ".role-avatar-image",
    ) as HTMLImageElement;
    const frameImg = view.host.querySelector(
      ".role-avatar-frame",
    ) as HTMLImageElement;
    act(() => {
      avatarImg.dispatchEvent(new Event("load"));
      frameImg.dispatchEvent(new Event("load"));
    });
    expect(view.host.querySelector('[data-has-image="true"]')).toBeTruthy();
    expect(view.host.querySelector('[data-has-frame="true"]')).toBeTruthy();

    act(() => {
      avatarImg.dispatchEvent(new Event("error"));
      frameImg.dispatchEvent(new Event("error"));
    });
    expect(view.host.querySelectorAll(".role-avatar-image")).toHaveLength(1);

    const heroImg = view.host.querySelector(".hero-avatar") as HTMLImageElement;
    act(() => {
      heroImg.dispatchEvent(new Event("error"));
    });
    expect(
      view.host.querySelector('[aria-label="天照头像不可用"]'),
    ).toBeTruthy();
    expect(
      view.host.querySelector('[aria-label="空式神头像不可用"]'),
    ).toBeTruthy();
    view.unmount();
  });
});
