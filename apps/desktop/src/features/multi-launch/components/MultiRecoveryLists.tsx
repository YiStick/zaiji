/** @file 恢复治理弹窗内的扁平列表分区：可认领运行中进程与未登记孤儿账号目录。 */
import type { CSSProperties } from 'react';
import { Badge, Button } from '@zaiji/ui';
import type { ClaimedProcess, OrphanAccountProfile } from '../model/recovery-types';

/** 扁平列表与条目共享轻量结构布局样式，全部复用 --z-* 语义令牌。 */
export const recoveryListStyle: CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
};
const sectionStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8 };
const rowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  padding: '10px 12px',
  borderRadius: 'var(--z-radius-recessed)',
  border: '1px solid var(--z-border-subtle)',
  background: 'var(--z-bg-recessed)',
};
const badgeRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6 };

/** 可认领运行中进程列表组件属性。 */
interface ClaimableProcessListProps {
  /** 已扫描得到的非绑定候选进程列表。 */
  readonly items: readonly ClaimedProcess[];
  /** 是否已完成至少一次扫描。 */
  readonly scanned: boolean;
  /** 当前正在执行的动作键。 */
  readonly busyKey: string;
  /** 认领一组候选进程回调。 */
  readonly onClaim: (items: readonly ClaimedProcess[], actionKey: string) => Promise<boolean>;
}

/** 渲染可确定性认领的运行中游戏进程扁平列表。
 * @param props 候选进程清单与认领回调。
 * @returns 进程认领分区节点。
 */
export function ClaimableProcessList({
  items,
  scanned,
  busyKey,
  onClaim,
}: ClaimableProcessListProps) {
  const busy = busyKey.length > 0;
  return (
    <section style={sectionStyle}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong>可确定性认领的运行中游戏进程（{items.length}）</strong>
        {items.length > 0 && (
          <Button
            size="sm"
            variant="primary"
            disabled={busy}
            loading={busyKey === 'claim-all'}
            onClick={() => void onClaim(items, 'claim-all')}
          >
            一键认领全部
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <p style={{ margin: 0, color: 'var(--z-text-2)' }}>
          {scanned ? '当前未发现待认领的本客户端游戏进程。' : '正在扫描可确定性匹配的运行中进程…'}
        </p>
      ) : (
        <ul style={recoveryListStyle}>
          {items.map((item) => (
            <li key={item.process.pid} style={rowStyle}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={badgeRowStyle}>
                  <Badge tone="brand">PID {item.process.pid}</Badge>
                  <Badge tone={item.confidence === 'full_deterministic' ? 'success' : 'warning'}>
                    {item.confidence === 'full_deterministic' ? '完整窗口指纹' : '仅命中账号目录'}
                  </Badge>
                  {item.account_id && (
                    <Badge tone="neutral">账号 {item.account_id.slice(0, 8)}</Badge>
                  )}
                </div>
                <span style={{ fontSize: 'var(--z-type-meta)', color: 'var(--z-text-2)' }}>
                  实例目录：{item.instance_dir}
                </span>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                loading={busyKey === `claim:${item.process.pid}`}
                onClick={() => void onClaim([item], `claim:${item.process.pid}`)}
              >
                认领
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** 孤儿账号目录列表组件属性。 */
interface OrphanAccountListProps {
  /** 未登记孤儿账号目录列表。 */
  readonly orphans: readonly OrphanAccountProfile[];
  /** 当前正在执行的动作键。 */
  readonly busyKey: string;
  /** 一键重挂回调。 */
  readonly onReattach: (orphan: OrphanAccountProfile) => Promise<boolean>;
  /** 请求打开清理二次确认弹框。 */
  readonly onRequestPurge: (accountId: string) => void;
}

/** 渲染未登记孤儿账号目录只读诊断与重挂/安全清理扁平列表。
 * @param props 孤儿目录列表与重挂/清理回调。
 * @returns 孤儿治理分区节点。
 */
export function OrphanAccountList({
  orphans,
  busyKey,
  onReattach,
  onRequestPurge,
}: OrphanAccountListProps) {
  const busy = busyKey.length > 0;
  return (
    <section style={sectionStyle}>
      <strong>未登记孤儿账号目录（{orphans.length}）</strong>
      {orphans.length === 0 ? (
        <p style={{ margin: 0, color: 'var(--z-text-2)' }}>未发现未登记的孤儿账号目录。</p>
      ) : (
        <ul style={recoveryListStyle}>
          {orphans.map((orphan) => {
            const isRunning = orphan.running_process !== null;
            return (
              <li key={orphan.account_id} style={rowStyle}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={badgeRowStyle}>
                    <Badge tone="neutral">目录 {orphan.account_id.slice(0, 8)}</Badge>
                    {orphan.has_login_cache_hint && <Badge tone="info">含登录缓存痕迹</Badge>}
                    {orphan.has_ready_marker ? (
                      <Badge tone="success">实例标记完好</Badge>
                    ) : (
                      <Badge tone="warning">待修复实例壳层</Badge>
                    )}
                    <Badge tone="neutral">联接 {orphan.junction_count}</Badge>
                    {orphan.running_process && (
                      <Badge tone="warning">
                        运行中 PID {orphan.running_process.pid}（不可清理）
                      </Badge>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busy}
                    loading={busyKey === `reattach:${orphan.account_id}`}
                    onClick={() => void onReattach(orphan)}
                  >
                    一键重挂
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy || isRunning}
                    loading={busyKey === `purge:${orphan.account_id}`}
                    onClick={() => onRequestPurge(orphan.account_id)}
                  >
                    安全清理
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
