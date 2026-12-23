/** @file 定义账号资源、结界卡及静态映射使用的数据结构。 */

/** 账号读取到的资源数量。 */
export interface AssetItem {
  /** 未参与映射的其他读取字段。 */
  [key: string]: unknown;
  /** 资源类型编号。 */
  id: number | string;
  /** 游戏配置中对应的资源名称，旧快照可能缺失。 */
  name?: string | null;
  /** 是否为已识别的限时资源；旧快照可能缺失。 */
  isLimited?: boolean;
  /** 限时资源的游戏配置说明，旧快照可能缺失。 */
  description?: string | null;
  /** 游戏配置中的期次名称。 */
  variant?: string | null;
  /** 游戏限时记录的到期时间，Unix 秒；缺失不表示永久。 */
  expiresAt?: number | null;
  /** 当前持有数量。 */
  amount: number;
}

/** 一种式神的碎片和契约书编号映射。 */
export interface FragmentDefinition {
  /** 对应式神编号。 */
  heroId: number | string;
  /** 碎片资源编号。 */
  shardId: number;
  /** 契约书资源编号。 */
  bookId: number | string;
  /** 合成需要的碎片数。 */
  required: number;
}

/** 用于展示碎片的式神静态资料。 */
export interface FragmentHero {
  /** 式神名称。 */
  name?: string;
  /** 稀有度。 */
  rarity?: string | null;
  /** 头像地址。 */
  avatar?: string | null;
}

/** 账号持有的单张结界卡。 */
export interface RealmCard {
  /** 卡片实例的唯一标识。 */
  uid?: string | number | null;
  /** 卡片类型编号。 */
  itemId?: number | string | null;
}

/** 游戏资料中的结界卡类型。 */
export interface RealmCardDefinition {
  /** 卡片类型编号。 */
  id: number | string;
  /** 卡片名称。 */
  name?: string;
  /** 卡片星级。 */
  star?: number;
  /** 展示策略：未核实为正常使用类型的配置项不预建零数量行；实际持有记录仍保留。 */
  defaultVisible?: boolean;
}

/** 一种结界卡各星级数量和合计。 */
export interface RealmCardSummary {
  /** 供动态表格读取的字段。 */
  [key: string]: unknown;
  /** 区分已知和未知卡片类型的分组键。 */
  id: string;
  /** 卡片名称。 */
  name: string;
  /** 一星卡片数量。 */
  star1: number;
  /** 二星卡片数量。 */
  star2: number;
  /** 三星卡片数量。 */
  star3: number;
  /** 四星卡片数量。 */
  star4: number;
  /** 五星卡片数量。 */
  star5: number;
  /** 六星卡片数量。 */
  star6: number;
  /** 无法确定星级的数量。 */
  unknownStar: number;
  /** 卡片总数。 */
  total: number;
}
