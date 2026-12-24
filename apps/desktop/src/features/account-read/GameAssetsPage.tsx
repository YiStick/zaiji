/** @file 在游戏资产页展示当前角色的资产分类和筛选结果，采用 2.0 catalog 骨架与三段式空态。 */
import { Button, EmptyState, NoticeBanner } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import { DataPanel } from './components/DataPanel';
import { useAccountLists } from './hooks/useAccountLists';
import type { useAccountRead } from './hooks/useAccountRead';
import '../../shared/styles/appearance.css';
import '../../shared/styles/hunling-grid.css';
import '../../shared/styles/resource-inventory.css';
import '../../shared/styles/role-grid.css';
import './styles/game-assets-20.css';
import './styles/hero-overview.css';
import './styles/hero-overview-sections.css';

/** GameAssetsPage 的输入与交互契约，各字段保留业务说明。 */
interface GameAssetsPageProps {
  /** 由应用统一管理的账号快照、资产和筛选状态。 */
  account: ReturnType<typeof useAccountRead>;
  /** 返回数据档案页面。 */
  goToReading: () => void;
}

/**
 * 展示游戏资产；未读取时提供标准三段式空状态引导前往数据档案。
 * @param props 共享读取状态和前往读取页的操作。
 * @returns 资产页面。
 */
export function GameAssetsPage({ account, goToReading }: GameAssetsPageProps) {
  /** data 是当前选择的账号快照。 */
  const { data } = account;
  /** assets 在此按需页面内计算，不让外观参考资料成为启动依赖。 */
  const assets = useAccountLists(account);

  return (
    <PageFrame
      page={pageDefinitions['game-assets']}
      skeleton="catalog"
      headerVariant="compact"
      className="game-assets-content"
    >
      {data ? (
        <>
          {account.historyView && account.activePid != null && (
            <NoticeBanner
              tone="warning"
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (account.activePid != null) account.selectAccount(account.activePid);
                  }}
                >
                  返回最新档案
                </Button>
              }
            >
              正在查看历史快照，当前角色与读取状态见顶部栏。
            </NoticeBanner>
          )}
          <DataPanel {...assets} data={data} />
        </>
      ) : (
        <EmptyState
          icon="folder"
          title="还没有读取游戏资产"
          description="读取角色后，即可在这里查看式神、御魂、契灵、外观与资源库存。"
          actionLabel="前往数据档案"
          onAction={goToReading}
        />
      )}
    </PageFrame>
  );
}
