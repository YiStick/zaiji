/** @file 根据游戏原分组及队伍名称筛选、分页展示队伍，筛选不改写原始名称与顺序。 */
import { useMemo, useState } from 'react';
import { Button, ChoiceMenu, Input, ListPagination } from '@zaiji/ui';
import { paginationRange } from '../../../shared/pagination';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { TeamPresetData } from '../../../shared/types/team-preset-types';
import { createPresetMemberResolver } from '../model/preset-members';
import { TeamPresetCard } from './TeamPresetCard';
import { TeamPresetStripOverview } from './TeamPresetStripOverview';

/** 卡片分页支持的标准每页数量选项。 */
const CARD_PAGE_SIZES = [8, 9, 12] as const;
/** 卡片每页数量仅接受规范中的三个选项。 */
type CardPageSize = (typeof CARD_PAGE_SIZES)[number];
/** 卡片列表初次打开时默认显示十二项。 */
const DEFAULT_CARD_PAGE_SIZE: CardPageSize = 12;

/** 已校验的预设和当前账号快照。 */
interface TeamPresetBrowserProps {
  /** 游戏原始预设与同一账号的资产。 */
  readonly presets: TeamPresetData;
  readonly snapshot: AccountSnapshot;
}

/** 筛选并展示队伍。@param props 预设及当前快照。@returns 原名原序的队伍浏览器。 */
export function TeamPresetBrowser({ presets, snapshot }: TeamPresetBrowserProps) {
  /** groupId、query 为本账号筛选；page、pageSize 使用项目统一分页规则。 */
  const [groupId, setGroupId] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<CardPageSize>(DEFAULT_CARD_PAGE_SIZE);
  const [showStripOverview, setShowStripOverview] = useState(false);
  /** resolveMembers 只在账号快照改变时重建索引，翻页与筛选复用同一份库存。 */
  const resolveMembers = useMemo(() => createPresetMemberResolver(snapshot), [snapshot]);
  /** teamById、groupNames 只按稳定编号关联，保留同名分组。 */
  const teamById = new Map(presets.teams.map((team) => [team.id, team]));
  const groupNames = new Map(
    presets.groups.flatMap((group) => group.teamIds.map((id) => [id, group.name] as const)),
  );
  const group = presets.groups.find((item) => item.id === groupId);
  const orderedIds = [
    ...new Set(
      presets.groups.flatMap((item) => item.teamIds).concat(presets.teams.map((team) => team.id)),
    ),
  ];
  const ordered = (group ? group.teamIds : orderedIds).flatMap((id) =>
    teamById.has(id) ? [teamById.get(id)!] : [],
  );
  const search = query.trim().normalize('NFKC').toLocaleLowerCase('zh-CN');
  const filtered = ordered.filter((team) =>
    team.name.normalize('NFKC').toLocaleLowerCase('zh-CN').includes(search),
  );
  const { current } = paginationRange(filtered.length, pageSize, page);
  const visible = filtered.slice(current * pageSize, (current + 1) * pageSize);
  /** 切换游戏分组并回到首页。@param id 游戏稳定分组编号，空值表示全部。@returns 无返回值。 */
  function selectGroup(id: string): void {
    setGroupId(id);
    setPage(0);
  }
  /** 修改队伍名称查询并回到首页。@param value 用户输入。@returns 无返回值。 */
  function searchTeams(value: string): void {
    setQuery(value);
    setPage(0);
  }
  /** 修改统一分页数量并回到首页。@param size 已校验的标准数量。@returns 无返回值。 */
  function changePageSize(size: CardPageSize): void {
    setPageSize(size);
    setPage(0);
  }
  /** 清空筛选后返回游戏分组原顺序。@returns 无返回值。 */
  function clearFilters(): void {
    setGroupId('');
    setQuery('');
    setPage(0);
  }
  return (
    <>
      <section className="team-preset-filters" aria-label="队伍预设筛选">
        <div className="team-preset-field">
          <span>游戏内分组</span>
          <ChoiceMenu
            size="sm"
            ariaLabel="游戏内分组"
            value={groupId}
            options={[
              { value: '', label: '全部分组' },
              ...presets.groups.map((item) => ({ value: item.id, label: item.name })),
            ]}
            onChange={selectGroup}
          />
        </div>
        <label>
          队伍名称
          <Input
            type="search"
            controlSize="sm"
            aria-label="队伍名称"
            placeholder="输入队伍名称"
            value={query}
            onChange={(event) => searchTeams(event.target.value)}
          />
        </label>
        <Button size="sm" variant="secondary" onClick={clearFilters}>
          清空筛选
        </Button>
        <Button
          size="sm"
          variant="secondary"
          active={showStripOverview}
          onClick={() => setShowStripOverview((prev) => !prev)}
        >
          {showStripOverview ? '收起配速与契灵条' : '配速与契灵总览'}
        </Button>
        <p role="status">
          共 {filtered.length} 支队伍 · {presets.groups.length} 个分组
        </p>
      </section>
      <p className="team-preset-help">
        阴阳师展示预设契灵，未配置时显示无需契灵；式神仅展示预设御魂。技能等级来自本次读取的具体实例。
      </p>
      {showStripOverview && visible.length > 0 && (
        <TeamPresetStripOverview
          teams={visible}
          groupNames={groupNames}
          resolveMembers={resolveMembers}
        />
      )}
      {presets.equipmentError !== null && (
        <p className="notice" role="alert">
          御魂方案关联读取失败，请重新读取账号。队伍成员仍可查看。
        </p>
      )}
      <div className="team-preset-list">
        {visible.map((team) => (
          <TeamPresetCard
            key={team.id}
            team={team}
            groupName={groupNames.get(team.id) ?? null}
            members={resolveMembers(team)}
          />
        ))}
      </div>
      {filtered.length === 0 && (
        <section className="empty-reading">
          <h2 className="empty-title">
            {query.trim() ? '没有匹配的队伍' : '当前分组暂无队伍预设'}
          </h2>
          <p>
            {query.trim()
              ? '试试其他名称，或清空筛选查看全部队伍。'
              : '游戏内保存队伍后，重新读取账号即可查看。'}
          </p>
          <Button size="sm" variant="secondary" onClick={clearFilters}>
            查看全部队伍
          </Button>
        </section>
      )}
      <ListPagination
        total={filtered.length}
        page={current + 1}
        pageSize={pageSize}
        onPageChange={(nextPage) => setPage(nextPage - 1)}
        pageSizeOptions={CARD_PAGE_SIZES}
        onPageSizeChange={(nextSize) => {
          const matched = CARD_PAGE_SIZES.find((value) => value === nextSize);
          if (matched != null) changePageSize(matched);
        }}
        hideOnSinglePage
      />
    </>
  );
}
