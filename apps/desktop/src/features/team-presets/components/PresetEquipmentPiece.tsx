/** @file 紧凑展示一个预设号位的御魂图标、右上角强化等级和原始主副属性。 */
import { SoulPieceCard } from '../../souls/display';
import type { SoulRecord } from '../../../shared/types/account-types';

/** 单个号位只接受已由装备编号匹配的御魂。 */
interface PresetEquipmentPieceProps {
  /** 当前号位与其实际记录，记录缺失时不伪造图标、强化或属性。 */
  readonly position: number;
  readonly soul: SoulRecord | undefined;
}

/** 展示单件详情。@param props 实际号位与御魂记录。@returns 保留缺失状态的紧凑详情卡。 */
export function PresetEquipmentPiece({ position, soul }: PresetEquipmentPieceProps) {
  return <SoulPieceCard soul={soul} position={position} label={`${position}号位`} />;
}
