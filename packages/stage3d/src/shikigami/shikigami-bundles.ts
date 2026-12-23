/** @file 式神分支完整角色、多皮肤与骨骼动作包目录。 */
import type {
  StageActionClipMeta,
  StageBackdropOption,
  StageCharacterBundle,
} from "../types.ts";

const NONE_BACKDROP: StageBackdropOption = {
  id: "none",
  label: "无背景模型（纯透明）",
  kind: "none",
  ready: true,
  desc: "仅显示角色 3D 模型，100% 透明融入桌面",
};

function clip(
  id: string,
  label: string,
  cat: StageActionClipMeta["cat"],
  dur: string,
  playable = true,
  fxTag?: string,
): StageActionClipMeta {
  return { id, label, cat, dur, playable, fxTag };
}

/** 不知火 · 蝶步韶华内置实模 16 套骨骼动作清单。 */
export const SHIRANUI_CLIPS: readonly StageActionClipMeta[] = [
  clip("idle", "待机呼吸", "陪伴", "2.0s"),
  clip("book", "展扇独舞", "表演", "4.5s", true, "✦ 月影·飞蝶"),
  clip("book2", "蝶舞星火", "表演", "5.2s", true, "✦ 孔明灯·原版蝶群"),
  clip("born", "离火登场", "表演", "4.5s"),
  clip("pose", "定格起势", "表演", "3.8s"),
  clip("touch_head", "摸头互动", "交互", "3.6s"),
  clip("touch_leg", "裙摆互动", "交互", "3.8s"),
  clip("win", "胜舞致意", "表演", "2.7s"),
  clip("idle2", "轻摇折扇", "陪伴", "1.3s"),
  clip("walk", "轻步慢行", "陪伴", "1.7s"),
  clip("watch", "凝望星海", "陪伴", "1.6s"),
  clip("skill0", "初舞·普攻", "战斗", "1.8s"),
  clip("skill1", "离影·星火", "战斗", "2.4s"),
  clip("skill2", "星火满天", "战斗", "3.2s"),
  clip("skill3", "烬染不夜", "战斗", "3.5s"),
  clip("hit", "受击后仰", "战斗", "0.9s"),
];

/** 式神分支完整角色与多皮肤目录。 */
export const SHIKIGAMI_CHARACTER_BUNDLES: readonly StageCharacterBundle[] = [
  {
    id: "shiranui",
    branch: "shikigami",
    name: "不知火",
    rarity: "SSR",
    portraitUrl: "/assets/shikigami/330.png",
    builtinLines: [
      {
        id: "b-shira-1",
        text: "星火满天，愿此舞能为你照亮长夜。",
        trigger: "book2",
        label: "蝶舞星火 (book2)",
      },
      {
        id: "b-shira-2",
        text: "月影婆娑，且随离岛之风共舞一曲吧。",
        trigger: "book",
        label: "展扇独舞 (book)",
      },
      {
        id: "b-shira-3",
        text: "嗯？突然摸头的话……我会害羞的。",
        trigger: "touch_head",
        label: "摸头互动 (touch_head)",
      },
      {
        id: "b-shira-4",
        text: "轻摇折扇，暂歇片刻吧，大人。",
        trigger: "idle2",
        label: "轻摇折扇 (idle2)",
      },
    ],
    skins: [
      {
        id: "shiranui-butterfly",
        name: "蝶步韶华",
        badge: "典藏 · 内置实模",
        sizeText: "内置直载",
        installed: true,
        glbUrl: "pet-model://localhost/shiranui/shiranui.glb",
        totalClipCount: 41,
        backdrops: [
          {
            id: "shiranui-lantern-moon",
            label: "离岛明月与孔明灯",
            kind: "skin",
            ready: true,
            triggerClips: ["book", "book2"],
            desc: "默认仅在播放 book / book2 时自动淡入，其余动作平滑归零",
          },
          NONE_BACKDROP,
        ],
        clips: SHIRANUI_CLIPS,
      },
      {
        id: "shiranui-base",
        name: "初始 · 离岛歌姬",
        badge: "初始",
        sizeText: "16.4 MB",
        installed: false,
        totalClipCount: 38,
        backdrops: [NONE_BACKDROP],
        clips: [
          clip("idle", "待机呼吸", "陪伴", "2.0s", false),
          clip("skill2", "星火满天", "战斗", "3.1s", false),
        ],
      },
      {
        id: "shiranui-hua",
        name: "星夜邀舞",
        badge: "花合战",
        sizeText: "19.2 MB",
        installed: false,
        totalClipCount: 40,
        backdrops: [NONE_BACKDROP],
        clips: [
          clip("idle", "星夜待机", "陪伴", "2.1s", false),
          clip("pose", "邀舞起势", "表演", "3.6s", false),
        ],
      },
    ],
  },
  {
    id: "sp-huojinshen",
    branch: "shikigami",
    name: "笼梦祸津神",
    rarity: "SP",
    portraitUrl: "/assets/pets/sp-huojinshen.png",
    builtinLines: [
      {
        id: "b-dream-1",
        text: "坠入这方绯色梦境，便无需再醒来了。",
        trigger: "book",
        label: "梦境展开 (book)",
      },
      {
        id: "b-dream-2",
        text: "你的心愿，我早已在梦中听见。",
        trigger: "touch_head",
        label: "轻触回应 (touch_head)",
      },
    ],
    skins: [
      {
        id: "dream-base",
        name: "初始 · 笼梦绯影",
        badge: "SP 初始",
        sizeText: "33.1 MB",
        installed: false,
        totalClipCount: 34,
        backdrops: [NONE_BACKDROP],
        clips: [
          clip("idle", "笼梦待机", "陪伴", "2.4s", false),
          clip("book", "梦境展开", "表演", "4.8s", false),
        ],
      },
    ],
  },
  {
    id: "ootengu",
    branch: "shikigami",
    name: "大天狗·高天铁羽",
    rarity: "UR",
    portraitUrl: "/assets/shikigami/611.webp",
    builtinLines: [
      {
        id: "b-tengu-1",
        text: "吾乃大义之翼，狂风听吾号令！",
        trigger: "win",
        label: "风刃收势 (win)",
      },
    ],
    skins: [
      {
        id: "ootengu-ur",
        name: "高天铁羽",
        badge: "UR 初始",
        sizeText: "18.0 MB",
        installed: false,
        totalClipCount: 29,
        backdrops: [NONE_BACKDROP],
        clips: [
          clip("idle", "振翼待机", "陪伴", "2.2s", false),
          clip("win", "风刃收势", "表演", "2.6s", false),
        ],
      },
    ],
  },
] as const;
