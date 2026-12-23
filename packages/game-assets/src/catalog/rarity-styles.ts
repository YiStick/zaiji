/** @file 阴阳师 7 品级字体着色单一数据源（基于客户端原版纹章逐行实测色值标定）。 */

/** 游戏全部 7 类式神与达摩品级标识。 */
export type GameRarity = "UR" | "SP" | "SSR" | "SR" | "R" | "N" | "素材";

/** 单个品级的游戏原版字形流光渐变、亮暗主字色与立体墨缘契约。 */
export interface GameRarityStyle {
  readonly rarity: GameRarity;
  readonly label: string;
  readonly title: string;
  readonly sampleHero: string;
  /** 字面纵向流光渐变（与客户端原版纹章一致：上深饱和 → 下亮高光）。 */
  readonly textGradient: string;
  /** 亮色和纸画布下的高对比式神名主字色。 */
  readonly glyphColor: string;
  /** 暗色玄漆画布下的高明度式神名主字色。 */
  readonly darkGlyphColor: string;
  /** 还原客户端原版字缘深色墨边与微立体托底投影。 */
  readonly glyphFilter: string;
  /** 是否为中文汉字品级（UR~N 微斜书法字形，素材正体颜楷）。 */
  readonly isCjk: boolean;
  /** 兼容保留色板采样渐变与描边参考色。 */
  readonly gradient: string;
  readonly textColor: string;
  readonly borderColor: string;
}

/** 构造四向 1px 原版深色字缘描边滤镜，确保底部亮高光在白纸与玄漆底均锐利分明。 */
function buildRimFilter(strokeHex: string, glowRgba: string): string {
  return [
    `drop-shadow(0.65px 0 0 ${strokeHex})`,
    `drop-shadow(-0.65px 0 0 ${strokeHex})`,
    `drop-shadow(0 0.9px 0 ${strokeHex})`,
    `drop-shadow(0 -0.55px 0 ${strokeHex})`,
    `drop-shadow(0 1px 1.4px ${glowRgba})`,
  ].join(" ");
}

/** 式神 7 品级字体色唯一权威字典（还原原版贴图色相，并对明/暗双底色标定 WCAG ≥ 4.8:1 对比度）。 */
export const GAME_RARITY_STYLES: Readonly<Record<GameRarity, GameRarityStyle>> =
  {
    UR: {
      rarity: "UR",
      label: "UR",
      title: "极阶幻彩",
      sampleHero: "妖刀姬 · 圣夜 (Yoto Hime)",
      textGradient:
        "linear-gradient(180deg, #E496FA 0%, #C8B9FC 34%, #A8E4F8 66%, #FEFBE6 100%)",
      glyphColor: "#5F35BD",
      darkGlyphColor: "#DEC0FF",
      glyphFilter: buildRimFilter("#333B6B", "rgba(51,59,107,0.56)"),
      isCjk: false,
      gradient:
        "linear-gradient(180deg, #E496FA 0%, #A8E4F8 54%, #FEFBE6 100%)",
      textColor: "#5F35BD",
      borderColor: "#B6A4FA",
    },
    SP: {
      rarity: "SP",
      label: "SP",
      title: "真阶绯金",
      sampleHero: "炼狱茨木童子 (Ibaraki)",
      textGradient:
        "linear-gradient(180deg, #F43841 0%, #FA6460 42%, #FFA096 74%, #FFCBB2 100%)",
      glyphColor: "#B01E24",
      darkGlyphColor: "#FF8D8A",
      glyphFilter: buildRimFilter("#46221C", "rgba(70,34,28,0.54)"),
      isCjk: false,
      gradient: "linear-gradient(180deg, #F43841 0%, #FFCBB2 100%)",
      textColor: "#B01E24",
      borderColor: "#FA6460",
    },
    SSR: {
      rarity: "SSR",
      label: "SSR",
      title: "稀世流金",
      sampleHero: "不知火 (Shiranui)",
      textGradient:
        "linear-gradient(180deg, #F5650E 0%, #FA9608 40%, #FDC406 72%, #FFF408 100%)",
      glyphColor: "#943D00",
      darkGlyphColor: "#FFC42E",
      glyphFilter: buildRimFilter("#2C1A0B", "rgba(44,26,11,0.58)"),
      isCjk: false,
      gradient: "linear-gradient(180deg, #F5650E 0%, #FFF408 100%)",
      textColor: "#943D00",
      borderColor: "#FA9608",
    },
    SR: {
      rarity: "SR",
      label: "SR",
      title: "名录紫晶",
      sampleHero: "姑获鸟 (Ubume)",
      textGradient:
        "linear-gradient(180deg, #8718BE 0%, #A622DB 45%, #CA3CE8 76%, #E55CF9 100%)",
      glyphColor: "#7A14AE",
      darkGlyphColor: "#EB88FF",
      glyphFilter: buildRimFilter("#20142D", "rgba(32,20,45,0.52)"),
      isCjk: false,
      gradient: "linear-gradient(180deg, #8718BE 0%, #E55CF9 100%)",
      textColor: "#7A14AE",
      borderColor: "#A622DB",
    },
    R: {
      rarity: "R",
      label: "R",
      title: "百鬼晴蓝",
      sampleHero: "座敷童子 (Zashiki)",
      textGradient:
        "linear-gradient(180deg, #0D5EBC 0%, #1974C8 45%, #2BA1EC 76%, #3CC0FC 100%)",
      glyphColor: "#0C4F9E",
      darkGlyphColor: "#66C2FF",
      glyphFilter: buildRimFilter("#142230", "rgba(20,34,48,0.52)"),
      isCjk: false,
      gradient: "linear-gradient(180deg, #0D5EBC 0%, #3CC0FC 100%)",
      textColor: "#0C4F9E",
      borderColor: "#1974C8",
    },
    N: {
      rarity: "N",
      label: "N",
      title: "庭院霜银",
      sampleHero: "灯笼鬼 (Chochin)",
      textGradient:
        "linear-gradient(180deg, #828287 0%, #A6A5A8 46%, #D4D3D4 78%, #F4F3F3 100%)",
      glyphColor: "#4E5058",
      darkGlyphColor: "#DCDCE0",
      glyphFilter: buildRimFilter("#1E1E20", "rgba(30,30,32,0.52)"),
      isCjk: false,
      gradient: "linear-gradient(180deg, #828287 0%, #F4F3F3 100%)",
      textColor: "#4E5058",
      borderColor: "#9E9DA0",
    },
    素材: {
      rarity: "素材",
      label: "素材",
      title: "育成灵青",
      sampleHero: "御行达摩 (Skill Daruma)",
      textGradient:
        "linear-gradient(180deg, #2BA6CF 0%, #4BB9DB 45%, #6CCBE6 76%, #8CE0F2 100%)",
      glyphColor: "#10627D",
      darkGlyphColor: "#76D7F2",
      glyphFilter: buildRimFilter("#1A262B", "rgba(26,38,43,0.52)"),
      isCjk: true,
      gradient: "linear-gradient(180deg, #2BA6CF 0%, #8CE0F2 100%)",
      textColor: "#10627D",
      borderColor: "#4BB9DB",
    },
  } as const;

/** 安全查询品级配色；未知输入默认回退 N 阶霜银。 */
export function getRarityStyle(rarity: string): GameRarityStyle {
  return Object.hasOwn(GAME_RARITY_STYLES, rarity)
    ? GAME_RARITY_STYLES[rarity as GameRarity]
    : GAME_RARITY_STYLES.N;
}
