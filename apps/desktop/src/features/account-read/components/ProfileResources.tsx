/** @file 两列展示档案卡的斗技、勋章、体力与勾玉，余额和未领取奖励分开。 */
import type { ReactNode } from 'react';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { profileDuelRank, profileDuelScoreIcon } from '../model/profile-duel-rank';
import { formatProfileNumber, profileResourceAmount } from '../model/profile-resources';
import { resourceIcon } from '../model/resource-icons';
import '../profile-resources.css';

/** 档案资源摘要只消费当前卡片的快照，不访问原生接口。 */
interface ProfileResourcesProps {
  /** 当前角色最近一次完整读取的快照。 */
  snapshot: AccountSnapshot;
}

/** 资源摘要的字段名称、读数及配套图标。 */
interface ProfileMetric {
  /** 界面显示的字段名。 */
  name: string;
  /** 积分或余额，空值时保留未读取状态。 */
  value: number | null | undefined;
  /** 斗技积分使用的单位。 */
  unit?: string;
  /** 配合字段名显示的图标。 */
  icon: ReactNode;
}

/** 资源字段顺序与既有资产盘点编号及图标映射一致。 */
const RESOURCE_ITEMS = [
  { name: '勋章', id: 900016 },
  { name: '体力', id: 900003 },
  { name: '勾玉', id: 900002 },
];

/**
 * 依次展示斗技与勋章、体力与勾玉两排数据。
 * @param props 当前角色快照，缺失余额保持未读取。
 * @returns 对应资源名称和值的语义列表。
 */
export function ProfileResources({ snapshot }: ProfileResourcesProps) {
  /** rank 只使用已读取的个人斗技积分，metrics 按卡片阅读顺序排列。 */
  const rank = profileDuelRank(snapshot.pvpScore);
  const metrics: ProfileMetric[] = [
    {
      name: '斗技积分',
      value: snapshot.pvpScore,
      unit: '分',
      icon: (
        <AssetImage
          className="profile-resource-icon"
          src={rank?.icon ?? profileDuelScoreIcon}
          alt={rank?.name ?? ''}
          title={rank?.name}
        />
      ),
    },
    ...RESOURCE_ITEMS.map(({ name, id }) => ({
      name,
      value: profileResourceAmount(snapshot, id),
      icon: <AssetImage className="profile-resource-icon" src={resourceIcon(name)} alt="" />,
    })),
  ];
  return (
    <dl className="profile-resources" aria-label="斗技与资源">
      {metrics.map((metric) => (
        <div key={metric.name}>
          <dt>
            {metric.icon}
            {metric.name}
          </dt>
          <dd>{formatProfileNumber(metric.value, metric.unit)}</dd>
        </div>
      ))}
    </dl>
  );
}
