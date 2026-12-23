/** @file 御魂套装配方的纯业务输入契约，支持具体套装、属性 2 件套及首领 2 件套。 */

/** 一条可选套装与最低件数；支持具体套装、散件或按方向匹配的 2/4 件套。 */
export interface SetRule {
  /** 套装编号；当 anyInDirection 为真或 direction 为“散件”/“全部”时允许为空。 */
  id: string;
  /** 所需最低件数（2、4 或 6）。 */
  count: number;
  /** 套装方向名称（如“全部”“散件”“暴击套”“首领御魂”）。 */
  direction: string;
  /** 为真时表示按 direction 任选同套凑齐 count 件（如 4+暴击2、必带首领2、2+2+2）。 */
  anyInDirection?: boolean;
}
