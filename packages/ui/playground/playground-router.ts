/** @file 活体设计系统 History API 语义化 URL 路由与查询参数同步器。 */
import { useCallback, useEffect, useState } from "react";
import {
  FONT_SIZE_PX_DEFAULT,
  clampFontSizePx,
  fontScaleToSizePx,
  isFontScaleMode,
  isFontStyleMode,
  isNeutralSurfaceId,
  normalizeDesignStyleId,
  sizePxToFontScale,
  type DensityMode,
  type DesignStyleId,
  type FontScaleMode,
  type FontStyleMode,
  type NeutralSurfaceId,
  type RadiusMode,
} from "@zaiji/ui";
import {
  PLAYGROUND_VIEW_META,
  type PlaygroundViewId,
} from "./playground-routes.tsx";

const VIEW_IDS = Object.keys(
  PLAYGROUND_VIEW_META,
) as readonly PlaygroundViewId[];

const PATH_TO_VIEW: Readonly<Record<string, PlaygroundViewId>> =
  Object.fromEntries(VIEW_IDS.map((id) => [PLAYGROUND_VIEW_META[id].path, id]));

const LEGACY_ALIASES: Readonly<Record<string, PlaygroundViewId>> = {
  "/": "comp-overview",
  "/colors": "colors",
  "/typography": "typography",
  "/foundations": "foundations",
  "/icons": "icons",
  "/layouts": "comp-layout",
  "/components": "comp-overview",
  "/stage3d": "stage3d",
  "/workbench": "workbench",
};

/** 从当前 location.pathname 解析规范路由标识。 */
export function resolveViewFromPath(pathname: string): PlaygroundViewId {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : "/";
  return PATH_TO_VIEW[clean] ?? LEGACY_ALIASES[clean] ?? "comp-overview";
}

/** 构造携带当前外观参数的完整相对 URL。 */
export function buildPlaygroundHref(
  viewId: PlaygroundViewId,
  params: {
    readonly style: DesignStyleId;
    readonly density: DensityMode;
    readonly radius: RadiusMode;
    readonly fontStyle: FontStyleMode;
    readonly fontScale: FontScaleMode;
    readonly fontSizePx?: number;
    readonly recipeId: string;
    readonly neutralSurface?: "auto" | NeutralSurfaceId;
  },
): string {
  const basePath = PLAYGROUND_VIEW_META[viewId].path;
  const sp = new URLSearchParams();
  if (params.style !== "glass") sp.set("style", params.style);
  if (params.density !== "comfortable") sp.set("density", params.density);
  if (params.radius !== "auto") sp.set("radius", params.radius);
  if (params.fontStyle !== "modern") sp.set("font", params.fontStyle);
  if (
    params.fontSizePx !== undefined &&
    params.fontSizePx !== FONT_SIZE_PX_DEFAULT
  ) {
    sp.set("fontSize", String(params.fontSizePx));
  } else if (params.fontScale !== "md") {
    sp.set("fontScale", params.fontScale);
  }
  if (params.recipeId !== "system") sp.set("recipe", params.recipeId);
  if (params.neutralSurface && params.neutralSurface !== "auto") {
    sp.set("neutral", params.neutralSurface);
  }
  const qs = sp.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/** 从初始 URL 查询串还原主题参数（自动无损迁移旧 zen/vault 参数）。 */
export function readInitialAppearanceQuery(): {
  readonly style: DesignStyleId;
  readonly density: DensityMode;
  readonly radius: RadiusMode;
  readonly fontStyle: FontStyleMode;
  readonly fontScale: FontScaleMode;
  readonly fontSizePx: number;
  readonly recipeId: string;
  readonly neutralSurface: "auto" | NeutralSurfaceId;
} {
  const sp = new URLSearchParams(window.location.search);
  const rawStyle = sp.get("style");
  const rawDensity = sp.get("density");
  const rawRadius = sp.get("radius");
  const rawFont = sp.get("font");
  const rawFontScale = sp.get("fontScale");
  const rawFontSize = sp.get("fontSize");
  const rawNeutral = sp.get("neutral");
  const style: DesignStyleId = normalizeDesignStyleId(rawStyle);
  const density: DensityMode =
    rawDensity === "dense" ||
    rawDensity === "compact" ||
    rawDensity === "spacious"
      ? rawDensity
      : "comfortable";
  const radius: RadiusMode =
    rawRadius === "sharp" ||
    rawRadius === "medium" ||
    rawRadius === "soft" ||
    rawRadius === "round"
      ? rawRadius
      : "auto";
  const fontStyle: FontStyleMode = isFontStyleMode(rawFont)
    ? rawFont
    : "modern";
  const fontSizePx =
    rawFontSize !== null
      ? clampFontSizePx(rawFontSize)
      : isFontScaleMode(rawFontScale)
        ? fontScaleToSizePx(rawFontScale)
        : FONT_SIZE_PX_DEFAULT;
  const fontScale: FontScaleMode = sizePxToFontScale(fontSizePx);
  const recipeId = sp.get("recipe") || "system";
  const neutralSurface: "auto" | NeutralSurfaceId = isNeutralSurfaceId(
    rawNeutral,
  )
    ? rawNeutral
    : "auto";
  return {
    style,
    density,
    radius,
    fontStyle,
    fontScale,
    fontSizePx,
    recipeId,
    neutralSurface,
  };
}

/** 绑定浏览器 History API 前进/后退与 URL 地址栏同步的路由 Hook。 */
export function usePlaygroundRoute(appearance: {
  readonly style: DesignStyleId;
  readonly density: DensityMode;
  readonly radius: RadiusMode;
  readonly fontStyle: FontStyleMode;
  readonly fontScale: FontScaleMode;
  readonly fontSizePx?: number;
  readonly recipeId: string;
  readonly neutralSurface?: "auto" | NeutralSurfaceId;
}) {
  const [activeView, setActiveView] = useState<PlaygroundViewId>(() =>
    resolveViewFromPath(window.location.pathname),
  );

  useEffect(() => {
    const onPopState = (): void => {
      setActiveView(resolveViewFromPath(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const nextHref = buildPlaygroundHref(activeView, appearance);
    const curHref = `${window.location.pathname}${window.location.search}`;
    if (curHref !== nextHref) {
      window.history.replaceState({ viewId: activeView }, "", nextHref);
    }
    document.title = `${PLAYGROUND_VIEW_META[activeView].label} · 崽记 Design System 2.0`;
  }, [activeView, appearance]);

  const navigate = useCallback(
    (nextId: string): void => {
      if (!(nextId in PLAYGROUND_VIEW_META)) return;
      const target = nextId as PlaygroundViewId;
      const nextHref = buildPlaygroundHref(target, appearance);
      if (`${window.location.pathname}${window.location.search}` !== nextHref) {
        window.history.pushState({ viewId: target }, "", nextHref);
      }
      setActiveView(target);
    },
    [appearance],
  );

  return { activeView, navigate };
}
