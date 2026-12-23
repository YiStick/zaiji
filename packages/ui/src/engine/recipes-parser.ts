/** @file 种子配色配方动态生成器与外部 unknown JSON 校验器（兼容 4 / 7 / 9 基因）。 */
import {
  isNeutralSurfaceId,
  resolveNeutralSurfacePreset,
  type NeutralSurfaceId,
} from "./neutral-surfaces.ts";
import { mixOklab } from "./oklch.ts";
import type { AppearanceRecipe } from "./recipes-builtin.ts";

const HEX6_RE = /^#[0-9A-Fa-f]{6}$/;

/** 校验可选十六进制字段是否合法（undefined 放行）。 */
function isOptionalHex(value: unknown): value is string | undefined {
  return (
    value === undefined || (typeof value === "string" && HEX6_RE.test(value))
  );
}

/**
 * 基于自由主色种子与中性表面基调动态合成完整 9 角色 AppearanceRecipe。
 * @param primary 主色种子（#RRGGBB）。
 * @param neutral 中性表面基调标识。
 * @param accent 可选点缀色种子（缺省与主色同步）。
 * @param name 可选展示名称。
 * @returns 完整可用的 9 角色 AppearanceRecipe。
 */
export function createSeedAppearanceRecipe(
  primary: string,
  neutral: NeutralSurfaceId = "slate",
  accent?: string,
  name = "自定义种子",
): AppearanceRecipe {
  const preset = resolveNeutralSurfacePreset("glass", neutral);
  const pUp = primary.toUpperCase();
  const aUp = (accent ?? primary).toUpperCase();
  const surface = preset.swatchLight.toUpperCase();
  return {
    id: `seed-${pUp.replace("#", "").toLowerCase()}-${neutral}`,
    kind: "custom",
    name,
    subtitle: `种子 ${pUp} · ${preset.name} 9 色体系`,
    seeds: {
      primary: pUp,
      secondary: preset.swatchDark,
      accent: aUp,
      highlight: mixOklab("#FFFFFF", aUp, 0.35),
      muted: mixOklab(preset.swatchDark, surface, 0.5),
      glow: mixOklab(pUp, aUp, 0.5),
      canvas: mixOklab(pUp, surface, 0.05),
      surface,
      border: mixOklab(preset.swatchDark, surface, 0.22),
      paper: surface,
      neutral,
    },
  };
}

/**
 * 校验外部导入的 unknown JSON 是否为合法的 AppearanceRecipe（向下兼容 4 / 7 / 9 基因）。
 * @param raw 待校验数据。
 * @returns 合法配方对象；校验失败返回 null。
 */
export function parseAppearanceRecipe(raw: unknown): AppearanceRecipe | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== "string" || !obj.id.trim()) return null;
  if (typeof obj.name !== "string" || !obj.name.trim()) return null;
  const seeds = obj.seeds;
  if (seeds === null || typeof seeds !== "object" || Array.isArray(seeds)) {
    return null;
  }
  const s = seeds as Record<string, unknown>;
  if (
    typeof s.primary !== "string" ||
    !HEX6_RE.test(s.primary) ||
    typeof s.secondary !== "string" ||
    !HEX6_RE.test(s.secondary) ||
    typeof s.accent !== "string" ||
    !HEX6_RE.test(s.accent) ||
    typeof s.paper !== "string" ||
    !HEX6_RE.test(s.paper)
  ) {
    return null;
  }
  if (
    !isOptionalHex(s.glow) ||
    !isOptionalHex(s.highlight) ||
    !isOptionalHex(s.muted) ||
    !isOptionalHex(s.canvas) ||
    !isOptionalHex(s.surface) ||
    !isOptionalHex(s.border)
  ) {
    return null;
  }
  if (s.neutral !== undefined && !isNeutralSurfaceId(s.neutral)) {
    return null;
  }
  return {
    id: obj.id.trim(),
    kind: obj.kind === "system" || obj.kind === "preset" ? obj.kind : "custom",
    name: obj.name.trim(),
    ...(typeof obj.subtitle === "string" ? { subtitle: obj.subtitle } : {}),
    ...(typeof obj.badge === "string" ? { badge: obj.badge } : {}),
    seeds: {
      primary: s.primary.toUpperCase(),
      secondary: s.secondary.toUpperCase(),
      accent: s.accent.toUpperCase(),
      paper: s.paper.toUpperCase(),
      ...(typeof s.highlight === "string"
        ? { highlight: s.highlight.toUpperCase() }
        : {}),
      ...(typeof s.muted === "string" ? { muted: s.muted.toUpperCase() } : {}),
      ...(typeof s.glow === "string" ? { glow: s.glow.toUpperCase() } : {}),
      ...(typeof s.canvas === "string"
        ? { canvas: s.canvas.toUpperCase() }
        : {}),
      ...(typeof s.surface === "string"
        ? { surface: s.surface.toUpperCase() }
        : {}),
      ...(typeof s.border === "string"
        ? { border: s.border.toUpperCase() }
        : {}),
      ...(isNeutralSurfaceId(s.neutral) ? { neutral: s.neutral } : {}),
    },
  };
}
