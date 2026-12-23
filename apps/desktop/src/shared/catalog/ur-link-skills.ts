/**
 * @file 维护已确认的 UR 联结技能及对应的其他式神形态。
 * UR_LINK_SKILLS 的编号是客户端式神类型编号，虚拟技能编号不表示游戏原始编号。
 */
/** 联结技能名称、真实或虚拟编号及对应形态。 */
interface LinkSkill {
  /** 用于展示的技能编号。 */
  id: string;
  /** 联结技能名称。 */
  name: string;
  /** 账号数据中应合并的内部编号。 */
  aliases: string[];
  /** 能够联结的式神形态。 */
  targets: string;
  /** 已核实的技能说明。 */
  description?: string;
}

/** 按式神类型编号索引的 UR 联结技能。 */
export const UR_LINK_SKILLS: Record<string, LinkSkill> = {
  '593': {
    id: 'reference-link-593',
    name: '追猎新章',
    aliases: [],
    targets: 'SSR 妖刀姬、SP 赤影妖刀姬',
    description:
      '受到伤害降低40%；未处于无法动作时，受到控制效果有50%概率免疫，触发后反击，每回合限1次。\n【联结切换】仅对被联结的其他品阶式神生效。任意非召唤物目标阵亡后可施放；切换登场时获得1个回合、提升100%暴击伤害，并对生命最低的敌方施加悬赏。\n悬赏：敌方场上至多存在1个；存在时攻击无视50%防御，携带者回合结束后提升30%行动条，每回合开始前限1次。',
  },
  '611': {
    id: '6114',
    name: '羽影相合',
    aliases: ['6114', '6115'],
    targets: 'SSR 大天狗、SP 少羽大天狗（待核实）',
  },
};
/**
 * UR_LINK_ICON 是经游戏图鉴截图核对的本地联结技能通用图标。
 */
export const UR_LINK_ICON = '/assets/skills/game-ur-link.png';
