/** @file 展示御魂名称、图标与已验证位置外框，供账号资产和计算结果复用。 */
import { SoulIcon } from './SoulIcon';

/** 御魂标识所需的最小展示资料，不依赖账号读取页面。 */
interface SoulIdentityProps {
  /** 待显示的御魂名称、装备类型与图标地址。 */
  row: {
    /** 已识别的名称或调用方提供的未知提示。 */
    name: string;
    /** 游戏装备类型编号，用于识别普通御魂的位置。 */
    equipId?: number | null;
    /** 已核对的图片地址，缺失时由头像组件显示占位。 */
    soulIcon?: string | null;
  };
}

/**
 * 展示御魂标识；特殊或未知位置不添加位置外框。
 * @param props 御魂的最小展示资料，其中 row 为当前御魂。
 * @returns 包含名称、图标与可选位置外框的标识区域。
 */
export function SoulIdentity({ row }: SoulIdentityProps) {
  return (
    <div className="soul-identity">
      <SoulIcon name={row.name} src={row.soulIcon} equipId={row.equipId} />
      <span>{row.name}</span>
    </div>
  );
}
