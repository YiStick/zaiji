/** @file 在阴阳师栏位展示预设契灵，不复用式神御魂文案或当前装备。 */
import { AssetImage } from '../../../shared/components/AssetImage';
import {
  presetHunlingImage,
  presetHunlingName,
  type PresetHunling as PresetHunlingData,
} from '../model/preset-hunling';
import '../styles/preset-hunling.css';

/** 阴阳师栏位只接收预设契灵关联结果。 */
interface PresetHunlingProps {
  /** 空值属于未知数据，不等同于无需契灵。 */
  readonly hunling: PresetHunlingData | null;
}

/** 展示预设契灵。@param props 预设绑定与库存关联结果。@returns 紧凑契灵卡或明确缺失状态。 */
export function PresetHunling({ hunling }: PresetHunlingProps) {
  if (!hunling || hunling.status !== 'ready') {
    /** label 区分真实空绑定、旧快照缺失与库存中未找到的实例。 */
    const label =
      hunling?.status === 'none'
        ? '无需契灵'
        : hunling?.status === 'missing'
          ? '契灵记录缺失'
          : '契灵未读取';
    return (
      <div
        className="preset-equipment-empty preset-hunling-state"
        aria-label={`预设契灵：${label}`}
      >
        <strong>
          {hunling?.status === 'none' ? (
            label
          ) : (
            <>
              <span>契灵</span>
              <span>{hunling?.status === 'missing' ? '记录缺失' : '未读取'}</span>
            </>
          )}
        </strong>
      </div>
    );
  }
  /** record、name、image 均只取预设关联的具体实例。 */
  const record = hunling.record;
  const name = presetHunlingName(record);
  const image = presetHunlingImage(record);
  return (
    <div
      className="preset-equipment-empty preset-hunling-card"
      role="group"
      aria-label={`预设契灵：${name}`}
    >
      {image && (
        <AssetImage
          src={image}
          alt={`${name}契灵`}
          className="preset-hunling-image"
          loading="lazy"
        />
      )}
      <strong>{name}</strong>
      <span className="preset-hunling-meta">
        {record.lv == null ? '等级未读取' : `${record.lv}级`} ·{' '}
        {record.star == null ? '星级未读取' : `${record.star}星`}
      </span>
    </div>
  );
}
