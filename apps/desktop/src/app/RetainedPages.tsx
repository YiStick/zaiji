/** @file 管理计算器和多开页面的首次加载及常驻挂载，切页继续保留表单状态并按可见性收敛后台同步。 */
import { lazy, memo, Suspense, useEffect, useState } from 'react';
import type { AccountReadState } from '../features/account-read/overview';
import { useBackgroundWindowTitles } from '../features/multi-launch/hooks/useBackgroundWindowTitles';
import type { useMultiAccounts } from '../features/multi-launch/hooks/useMultiAccounts';
import type { RoleIdentity } from '../shared/identity/role-identity';
import { LoadBoundary } from '../shared/components/LoadBoundary';
import { soulCalculatorPage } from './navigation';

/** 两个页面首次访问才加载，不能因离开页面而丢失表单或轮询。 */
const SoulCalculatorPage = lazy(() =>
  import('../features/soul-calculator/SoulCalculatorPage').then((module) => ({
    default: module.SoulCalculatorPage,
  })),
);
const MultiLaunchPage = lazy(() =>
  import('../features/multi-launch/MultiLaunchPage').then((module) => ({
    default: module.MultiLaunchPage,
  })),
);

/** 常驻页面只接收所需的应用状态。 */
interface RetainedPagesProps {
  /** 当前导航编号和账号读取状态。 */
  readonly section: string;
  readonly account: AccountReadState;
  /** 已核对身份及唯一的多开账号控制器。 */
  readonly knownRoles: RoleIdentity[];
  readonly multiAccounts: ReturnType<typeof useMultiAccounts>;
  /** 返回读取页，不在子页面重新创建读取流程。 */
  readonly onReading: () => void;
}

/** 保留后台页面；经 memo 隔离，避免弹窗开关或无关主题/桌宠状态触发隐藏页重渲染。 */
export const RetainedPages = memo(function RetainedPages({
  section,
  account,
  knownRoles,
  multiAccounts,
  onReading,
}: RetainedPagesProps) {
  /** opened 仅记录访问事实，显示状态直接由 section 派生。 */
  const [calculatorOpened, setCalculatorOpened] = useState(false);
  const [multiOpened, setMultiOpened] = useState(false);
  /** keepMultiMounted 表示多开页已挂载保活；切离多开页期间统一交由事件驱动同步已核对角色标题。 */
  const keepMultiMounted = section === 'windows' || multiOpened;
  useBackgroundWindowTitles(multiAccounts.accounts, section !== 'windows');
  useEffect(() => {
    if (section === soulCalculatorPage.id) setCalculatorOpened(true);
    if (section === 'windows') setMultiOpened(true);
  }, [section]);
  return (
    <>
      {(section === soulCalculatorPage.id || calculatorOpened) && (
        <div hidden={section !== soulCalculatorPage.id}>
          <LoadBoundary>
            <Suspense
              fallback={
                <div className="content" role="status">
                  正在加载御魂计算…
                </div>
              }
            >
              <SoulCalculatorPage account={account} goToReading={onReading} />
            </Suspense>
          </LoadBoundary>
        </div>
      )}
      {keepMultiMounted && (
        <div hidden={section !== 'windows'}>
          <LoadBoundary>
            <Suspense
              fallback={
                <div className="content" role="status">
                  正在加载多开窗口…
                </div>
              }
            >
              <MultiLaunchPage
                knownRoles={knownRoles}
                controller={multiAccounts}
                active={section === 'windows'}
              />
            </Suspense>
          </LoadBoundary>
        </div>
      )}
    </>
  );
});
