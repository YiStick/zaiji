/** @file 复用御魂套装图标与已核实的号位外框，不在未知位置上猜测外框。 */
import { ShikigamiAvatar } from '@zaiji/game-assets';
import { AssetImage } from '../../../shared/components/AssetImage';
import { soulPosition } from '../souls';

/** 御魂图标只接收已解析素材及原始装备类型编号。 */
interface SoulIconProps {
  /** 套装名称用于图片替代文本。 */
  readonly name: string;
  /** 本地素材地址，缺失时显示公共占位。 */
  readonly src?: string | null;
  /** 游戏装备类型编号，用于验证真实号位。 */
  readonly equipId?: number | null;
}

/** 展示御魂图标。@param props 名称、图片地址和原始装备类型。@returns 带已验证号位外框的图标。 */
export function SoulIcon({ name, src, equipId }: SoulIconProps) {
  /** position 为空时不使用任何号位外框。 */
  const position = soulPosition(equipId);
  return (
    <span className="soul-icon-frame">
      <ShikigamiAvatar src={src} name={name} className="soul-icon" />
      {position && (
        <AssetImage
          className="soul-position-frame"
          src={`/assets/souls/frame-${position}.png`}
          alt=""
          aria-hidden="true"
        />
      )}
    </span>
  );
}
