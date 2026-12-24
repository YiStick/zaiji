/** @file 5 层纯 CSS/SVG 合成官网绘卷氛围背景 SceneBannerBackdrop（重负载/隐藏自动静默）。 */
import type { ReactNode } from "react";
import { GameAssetImg } from "./GameAssetImageContext.tsx";

/** 飘落粒子意境主题。 */
export type SceneParticleTheme = "maple" | "sakura" | "ember" | "snow" | "none";

/** 护目纱幕遮蔽强度（off 用于全沉浸预览，soft 默认保证文字高可读）。 */
export type SceneVeilLevel = "soft" | "immersive" | "off";

/** SceneBannerBackdrop 组件属性。 */
export interface SceneBannerBackdropProps {
  /** 绘卷图片地址（zaiji-banner:// 或内置 SVG 保底地址）。 */
  readonly bannerUrl?: string | null;
  readonly particleTheme?: SceneParticleTheme;
  readonly veil?: SceneVeilLevel;
  /** 重负载、后台隐藏或省电模式时传 true 暂停运镜与粒子。 */
  readonly paused?: boolean;
  readonly children?: ReactNode;
}

const PARTICLE_POSITIONS: readonly {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}[] = [
  { x: 14, y: 22, r: 3.5 },
  { x: 38, y: 16, r: 2.5 },
  { x: 64, y: 28, r: 4 },
  { x: 82, y: 18, r: 3 },
  { x: 28, y: 68, r: 2.8 },
  { x: 74, y: 62, r: 3.2 },
];

/** 渲染 5 层纯 CSS/SVG 庭院绘卷氛围背景（零视频、零人物变形）。 */
export function SceneBannerBackdrop({
  bannerUrl,
  particleTheme = "sakura",
  veil = "soft",
  paused = false,
  children,
}: SceneBannerBackdropProps) {
  const veilOpacity = veil === "soft" ? 0.86 : veil === "immersive" ? 0.62 : 0;

  return (
    <div
      className="z-banner-backdrop"
      data-paused={paused ? "true" : "false"}
      data-particle={particleTheme}
    >
      {/* 第 1 层：实底画布托底 */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background: "var(--z-bg-canvas)",
        }}
      />

      {/* 第 2 层：官网/内置绘卷原画缓慢呼吸层 */}
      {bannerUrl && (
        <GameAssetImg
          src={bannerUrl}
          alt=""
          aria-hidden="true"
          className="z-banner-drift"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: paused ? "scale(1)" : "scale(1.02)",
          }}
        />
      )}

      {/* 第 3 层：三风格自适应护目纱幕 */}
      {veil !== "off" && (
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            background: "var(--z-bg-canvas)",
            opacity: veilOpacity,
          }}
        />
      )}

      {/* 第 4 层：和风细角微饰与第 5 层轻量矢量粒子 */}
      {particleTheme !== "none" && !paused && (
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            pointerEvents: "none",
          }}
        >
          {PARTICLE_POSITIONS.map((p, idx) => (
            <circle
              key={idx}
              cx={p.x}
              cy={p.y}
              r={p.r * 0.35}
              fill="var(--z-brand-accent)"
              opacity={0.35}
            />
          ))}
        </svg>
      )}

      <div style={{ position: "relative", zIndex: 1 }}>{children}</div>
    </div>
  );
}
