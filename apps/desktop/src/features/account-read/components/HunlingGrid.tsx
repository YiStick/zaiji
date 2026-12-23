/** @file 以实例卡片展示契灵外观、对应角色及术印。 */
import catalog from '../../../shared/catalog/data/contract-spirits.json';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { DataRow } from '../../../shared/types/account-types';
import { markIcon, markRole } from '../../assets/hunling-mark-icons';
import { HunlingArtwork } from './HunlingArtwork';

/** 游戏与参考资料中的契灵和术印名称及说明。 */
const definitions: Record<string, { name: string; desc: string }> = catalog;

/** HunlingGrid 的输入与交互契约，各字段保留业务说明。 */
interface HunlingGridProps {
  rows: DataRow[];
}

/**
 * 展示当前分页内的契灵实例，按术印编号汇总每只契灵的重复术印。
 * @param props 已筛选并分页的契灵行。
 * @returns 契灵卡片网格。
 */
export function HunlingGrid({ rows }: HunlingGridProps) {
  return (
    <div className="hunling-grid">
      {rows.map((row) => {
        /** image 和 marks 使用读取值，未识别数据不推断。 */
        const image = /^(100|101|102|103|104|105|106|107)$/.test(String(row.id))
          ? `/assets/hunlings/${row.id}`
          : null;
        const marks = Array.isArray(row.marks) ? row.marks : null;
        /** 相同编号表示同一术印；同名但编号不同的效果不合并。 */
        const counts = new Map<string, { id: unknown; count: number }>();
        marks?.forEach((id: unknown) => {
          /** key 统一数字与字符串编号，以首次出现的顺序展示。 */
          const key = String(id);
          const group = counts.get(key);
          if (group) group.count += 1;
          else counts.set(key, { id, count: 1 });
        });
        return (
          <article className="hunling-card" key={String(row.uid)}>
            <div className="hunling-heading">
              {image && <HunlingArtwork image={image} shiny={row.shiny === true} />}
              <div className="hunling-identity">
                <strong>{row.name ?? '未知契灵'}</strong>
                <dl className="hunling-details">
                  <div>
                    <dt>品质</dt>
                    <dd>{typeof row.shinyText === 'string' ? row.shinyText : '未读取'}</dd>
                  </div>
                  <div>
                    <dt>星级</dt>
                    <dd>{row.star == null ? '未读取' : `${row.star}星`}</dd>
                  </div>
                  <div>
                    <dt>等级</dt>
                    <dd>{row.level == null ? '未读取' : `${row.level}级`}</dd>
                  </div>
                  <div>
                    <dt>阴阳师／英杰</dt>
                    <dd>{markRole(row.mark_gid)}</dd>
                  </div>
                </dl>
              </div>
            </div>
            {marks && marks.length ? (
              <div className="hunling-marks">
                {Array.from(counts.values()).map(({ id, count }) => {
                  /** info 和 icon 分别是术印文字与对应角色技能图标。 */
                  const info = definitions[String(id)];
                  const icon = markIcon(id);
                  return (
                    <div
                      className="hunling-mark"
                      key={String(id)}
                      title={info?.desc ?? '术印资料未识别'}
                    >
                      {icon ? (
                        <AssetImage src={icon} alt="" />
                      ) : (
                        <span className="hunling-mark-placeholder">✦</span>
                      )}
                      <span>
                        {count} × {info?.name ?? `未知术印（${id ?? '未读取'}）`}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="hunling-empty">{marks ? '暂无术印' : '术印未读取'}</p>
            )}
          </article>
        );
      })}
    </div>
  );
}
