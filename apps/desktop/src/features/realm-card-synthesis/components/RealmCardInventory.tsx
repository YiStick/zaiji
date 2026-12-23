/** @file 按星级展示合成材料、达标卡和未归类库存，沿用游戏资产的结界卡图标。 */
import { useId } from 'react';
import { RealmCardIdentity } from '@zaiji/game-assets';
import {
  SectionHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { REALM_CARD_STARS } from '../model/synthesis-inventory';
import type { SynthesisInventory } from '../model/synthesis-inventory';

/** 库存面板消费当前快照的汇总。 */
interface RealmCardInventoryProps {
  /** 已验证并按保留条件分类的卡片汇总。 */
  readonly inventory: SynthesisInventory;
  /** 推荐使用的最新角色库存来源。 */
  readonly snapshot: Pick<AccountSnapshot, 'name' | 'captured_at'>;
}

/** 按行说明实际卡类和材料用途，留用数量独立展示。 */
const INVENTORY_ROWS = [
  { key: 'taiyin', name: '太阴符咒', icon: true },
  { key: 'variant', name: '非太阴材料', icon: false },
  { key: 'keptTaiko', name: '太鼓', icon: true, note: '本轮留用' },
  { key: 'keptFish', name: '斗鱼', icon: true, note: '本轮留用' },
] as const;

/** 呈现库存和采集时间。@param props 库存与来源。@returns 同一角色的星级统计面板。 */
export function RealmCardInventory({ inventory, snapshot }: RealmCardInventoryProps) {
  /** titleId 供区域和数据表共用可访问名称。 */
  const titleId = useId();
  /** captured 使用客户端日期格式显示，旧档案缺失时间时保留未知提示。 */
  const captured = Date.parse(snapshot.captured_at ?? '');
  const time = Number.isFinite(captured)
    ? new Date(captured).toLocaleString('zh-CN')
    : '读取时间未知';
  /** keptTaiko 和 keptFish 汇总推荐中独立保留的两种成品。 */
  const keptTaiko = Object.values(inventory.keptTaiko).reduce((sum, count) => sum + count, 0);
  const keptFish = Object.values(inventory.keptFish).reduce((sum, count) => sum + count, 0);
  return (
    <section className="panel synthesis-panel synthesis-inventory" aria-labelledby={titleId}>
      <div className="synthesis-inventory-overview">
        <SectionHeader
          id={titleId}
          title="库存快照"
          description={`${snapshot.name || '当前角色'} · ${time}`}
        />
        <dl className="synthesis-inventory-metrics">
          <div>
            <dt>库存合计</dt>
            <dd>
              <strong>{inventory.total.toLocaleString('zh-CN')}</strong> 张
            </dd>
          </div>
          <div>
            <dt>留用太鼓</dt>
            <dd>
              <strong>{keptTaiko.toLocaleString('zh-CN')}</strong> 张
            </dd>
          </div>
          <div>
            <dt>留用斗鱼</dt>
            <dd>
              <strong>{keptFish.toLocaleString('zh-CN')}</strong> 张
            </dd>
          </div>
        </dl>
      </div>
      <details className="synthesis-rules">
        <summary>查看各星级库存</summary>
        <Table ariaLabel="各星级库存" containerClassName="synthesis-table-scroll">
          <TableHead>
            <TableRow>
              <TableHeaderCell scope="col">卡片</TableHeaderCell>
              {REALM_CARD_STARS.map((star) => (
                <TableHeaderCell key={star} scope="col" numeric className="synthesis-number">
                  {star} 星
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {INVENTORY_ROWS.map((row) => (
              <TableRow key={row.key}>
                <TableHeaderCell scope="row">
                  {row.icon ? <RealmCardIdentity name={row.name} size="md" /> : row.name}
                  {'note' in row && <small className="synthesis-row-note">{row.note}</small>}
                </TableHeaderCell>
                {REALM_CARD_STARS.map((star) => (
                  <TableCell numeric className="synthesis-number" key={star}>
                    {inventory[row.key][star]}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {inventory.unclassified > 0 && (
          <p className="synthesis-note">
            有 {inventory.unclassified} 张卡片资料待核对，已从推荐中排除。
          </p>
        )}
      </details>
    </section>
  );
}
