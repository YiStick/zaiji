/** @file 阴阳师与英杰分支 6 大主角完整皮肤与动作目录。 */
import type {
  StageActionClipMeta,
  StageBackdropOption,
  StageCharacterBundle,
} from "../types.ts";
import { buildOtherOnmyojiBundles } from "./onmyoji-other-heroes.ts";

const NONE_BG: StageBackdropOption = {
  id: "none",
  label: "无背景模型（纯透明）",
  kind: "none",
  ready: true,
  desc: "仅显示主角与御灵 3D 模型，透明融入桌面",
};

/** 构造阴阳师动作剪辑元数据。 */
export function createOnmyojiClip(
  id: string,
  label: string,
  cat: StageActionClipMeta["cat"],
  dur: string,
  playable = true,
  fxTag?: string,
): StageActionClipMeta {
  return { id, label, cat, dur, playable, fxTag };
}

const SEIMEI_RAW: readonly (readonly [
  string,
  string,
  StageActionClipMeta["cat"],
  string,
  string?,
])[] = [
  ["idle_s", "少时待机", "陪伴", "1.6s"],
  ["yard_idle_0", "庭院闲憩", "陪伴", "5.4s", "✦ 笔案卷轴"],
  ["idle2", "轻摇折扇", "陪伴", "0.9s"],
  ["book", "式神录展示", "表演", "4.5s"],
  ["born", "少时登场", "表演", "3.4s"],
  ["pose", "定格起势", "表演", "3.7s"],
  ["watch", "凝望远方", "陪伴", "2.0s"],
  ["win", "胜景致意", "表演", "2.8s"],
  ["walk", "轻步前行", "陪伴", "1.3s"],
  ["touch_s", "轻触互动", "交互", "5.1s"],
  ["fumo", "抚摸爱犬", "交互", "2.5s", "✦ 庭院赤柴"],
  ["doumao", "逗猫嬉戏", "交互", "6.6s", "✦ 三花猫·狗尾草"],
  ["summon", "绘符召唤", "表演", "1.6s"],
  ["skill0", "符咒·生", "战斗", "1.8s"],
  ["skill1", "言灵·守/星", "战斗", "1.8s"],
  ["skill3", "灵符破邪", "战斗", "1.0s"],
];

/** 晴明 · 少时之约内置实模 16 套骨骼动作清单。 */
export const SEIMEI_CHILD_CLIPS: readonly StageActionClipMeta[] =
  SEIMEI_RAW.map(([id, label, cat, dur, fx]) =>
    createOnmyojiClip(id, label, cat, dur, true, fx),
  );

/** 阴阳师与英杰分支完整 6 大主角目录。 */
export const ONMYOJI_CHARACTER_BUNDLES: readonly StageCharacterBundle[] = [
  {
    id: "seimei",
    branch: "onmyoji",
    name: "晴明",
    rarity: "阴阳师",
    portraitUrl: "/assets/roles/10.png",
    defaultTotemId: "shinryu",
    supportedTotemIds: ["shinryu", "hakuzosu"],
    builtinLines: (
      [
        [
          "b-seimei-1",
          "idle_s",
          "少时待机 (idle_s)",
          "星移斗转，今日庭院的风格外清朗呢。",
        ],
        [
          "b-seimei-2",
          "skill1",
          "言灵·守 (skill1)",
          "急急如律令！言灵·守，护佑吾辈平安！",
        ],
        [
          "b-seimei-3",
          "doumao",
          "逗猫嬉戏 (doumao)",
          "小白，过来一起玩狗尾草吧～",
        ],
        [
          "b-seimei-4",
          "fumo",
          "抚摸回应 (fumo)",
          "诶？别总把我当小孩子摸头呀……",
        ],
      ] as const
    ).map(([id, trigger, label, text]) => ({ id, trigger, label, text })),
    skins: [
      {
        id: "seimei-child",
        name: "少时之约（幼年）",
        badge: "幼年皮肤 · 内置实模",
        sizeText: "内置直载",
        installed: true,
        glbUrl: "pet-model://localhost/seimei/seimei-child.glb",
        totalClipCount: 31,
        backdrops: [NONE_BG],
        clips: SEIMEI_CHILD_CLIPS,
      },
      ...(
        [
          [
            "seimei-base",
            "初始 · 白衣星轨",
            "阴阳师初始",
            "14.8 MB",
            26,
            "执扇待机",
            "言灵·星",
          ],
          [
            "seimei-dark",
            "黑晴明 · 玄夜暗影",
            "剧情限定",
            "16.2 MB",
            28,
            "玄衣待机",
            "暗言灵·灭",
          ],
        ] as const
      ).map(
        ([id, name, badge, sizeText, totalClipCount, idleLbl, skillLbl]) => ({
          id,
          name,
          badge,
          sizeText,
          installed: false,
          totalClipCount,
          backdrops: [NONE_BG],
          clips: [
            createOnmyojiClip("idle", idleLbl, "陪伴", "2.2s", false),
            createOnmyojiClip("skill1", skillLbl, "战斗", "2.8s", false),
          ],
        }),
      ),
    ],
  },
  ...buildOtherOnmyojiBundles(),
];
