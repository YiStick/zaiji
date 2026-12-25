/** @file 验证 10 枚桌崽右键和风图标 PetMenuIcon 与式神小头像回退组件 PetCharacterAvatarIcon。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import {
  GameAssetImageProvider,
  PET_MENU_ICONS,
  PET_MENU_ICON_NAMES,
  PetCharacterAvatarIcon,
  PetMenuIcon,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("@zaiji/game-assets 桌崽右键和风图标与式神小头像核验", () => {
  it("PetMenuIcon 完整渲染 10 枚桌崽和风图标，支持自定义像素/档位尺寸与暗色护晕", () => {
    expect(PET_MENU_ICON_NAMES).toHaveLength(10);
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <div>
          {PET_MENU_ICON_NAMES.map((name) => (
            <PetMenuIcon
              key={name}
              name={name}
              size={name === "quit" ? 24 : "md"}
              label={PET_MENU_ICONS[name].actionTitle}
            />
          ))}
        </div>,
      );
    });

    expect(host.querySelectorAll("svg[data-pet-icon]")).toHaveLength(10);
    expect(
      host
        .querySelector('svg[data-pet-icon="workbench"]')
        ?.getAttribute("class"),
    ).toContain("z-game-halo");
    expect(
      host.querySelector('svg[data-pet-icon="hide"]')?.getAttribute("class"),
    ).toContain("z-game-halo");
    expect(
      host.querySelector('svg[data-pet-icon="quit"]')?.getAttribute("width"),
    ).toBe("24");

    act(() => root.unmount());
    host.remove();
  });

  it("PetCharacterAvatarIcon 接入发布态图片解析，空白或破图时诚实回退并在切址后恢复", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <GameAssetImageProvider resolveSrc={(src) => `/pub${src}`}>
          <div>
            <PetCharacterAvatarIcon
              avatarSrc="/assets/shikigami/330.png"
              alt="不知火"
            />
            <PetCharacterAvatarIcon
              avatarSrc="   "
              size="xs"
              fallbackIcon="gallery"
            />
          </div>
        </GameAssetImageProvider>,
      );
    });

    const avatarImg = host.querySelector(
      'img[alt="不知火"]',
    ) as HTMLImageElement | null;
    expect(avatarImg?.getAttribute("src")).toBe(
      "/pub/assets/shikigami/330.png",
    );
    const galleryFallback = host.querySelector('svg[data-pet-icon="gallery"]');
    expect(galleryFallback?.getAttribute("width")).toBe("14");

    act(() => {
      avatarImg!.dispatchEvent(new Event("error"));
    });
    expect(host.querySelector('img[alt="不知火"]')).toBeNull();
    expect(host.querySelector('svg[data-pet-icon="switch"]')).not.toBeNull();

    act(() => {
      root.render(
        <GameAssetImageProvider resolveSrc={(src) => `/pub${src}`}>
          <PetCharacterAvatarIcon
            avatarSrc="/assets/shikigami/611.png"
            alt="大天狗"
          />
        </GameAssetImageProvider>,
      );
    });
    expect(host.querySelector('img[alt="大天狗"]')?.getAttribute("src")).toBe(
      "/pub/assets/shikigami/611.png",
    );

    act(() => root.unmount());
    host.remove();
  });
});
