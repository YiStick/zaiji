/** @file 六位阴阳师与英杰的已验证编号、形象和御灵，供资产与阵容展示共用。 */

/** 角色资料不包含账号实例等级或当前装备皮肤。 */
interface RoleCatalogEntry {
  /** 游戏角色名称、所属类别及原始形象。 */
  readonly name: string;
  readonly group: 'onmyoji' | 'champions';
  readonly avatar: string;
  /** 御灵类型编号和名称，用于关联读取记录。 */
  readonly spiritId: number;
  readonly spiritName: string;
}

/** 编号与角色形象来源见 public/assets/roles/资料说明.md。 */
export const roleCatalog: ReadonlyMap<number | string, RoleCatalogEntry> = new Map([
  [
    10,
    {
      name: '晴明',
      group: 'onmyoji',
      avatar: '/assets/roles/10.png',
      spiritId: 900,
      spiritName: '神龙',
    },
  ],
  [
    11,
    {
      name: '神乐',
      group: 'onmyoji',
      avatar: '/assets/roles/11.png',
      spiritId: 901,
      spiritName: '白藏主',
    },
  ],
  [
    13,
    {
      name: '源博雅',
      group: 'onmyoji',
      avatar: '/assets/roles/13.png',
      spiritId: 903,
      spiritName: '黑豹',
    },
  ],
  [
    12,
    {
      name: '八百比丘尼',
      group: 'onmyoji',
      avatar: '/assets/roles/12.png',
      spiritId: 902,
      spiritName: '孔雀',
    },
  ],
  [
    15,
    {
      name: '源赖光',
      group: 'champions',
      avatar: '/assets/roles/15.png',
      spiritId: 910,
      spiritName: '鬼兵部',
    },
  ],
  [
    16,
    {
      name: '藤原道长',
      group: 'champions',
      avatar: '/assets/roles/16.png',
      spiritId: 906,
      spiritName: '八咫乌',
    },
  ],
]);

export type { RoleCatalogEntry };
