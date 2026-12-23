/** @file 顶栏角色胶囊 AccountRoleCapsule 与 8 域局部同步 ScopedSyncControl。 */
import { Button, Card, Checkbox, IconButton, StatusDot } from "@zaiji/ui";
import {
  EIGHT_SYNC_SCOPES,
  type SyncScopeId,
} from "../catalog/domain-metadata.ts";

/** AccountRoleCapsule 顶栏角色胶囊属性。 */
export interface AccountRoleCapsuleProps {
  readonly roleName: string;
  readonly serverName?: string;
  readonly starred?: boolean;
  readonly readStatus: "ready" | "unloaded" | "syncing" | "failed";
  readonly onSwitchClick?: () => void;
  readonly onToggleStar?: () => void;
  readonly onQuickRefresh?: () => void;
}

/** 渲染一体化顶栏多角色切换、主玩星标与原地单读胶囊。 */
export function AccountRoleCapsule({
  roleName,
  serverName,
  starred = false,
  readStatus,
  onSwitchClick,
  onToggleStar,
  onQuickRefresh,
}: AccountRoleCapsuleProps) {
  const tone =
    readStatus === "ready"
      ? "success"
      : readStatus === "syncing"
        ? "info"
        : readStatus === "failed"
          ? "danger"
          : "neutral";
  const statusText =
    readStatus === "ready"
      ? "已读取"
      : readStatus === "syncing"
        ? "同步中"
        : readStatus === "failed"
          ? "读取失败"
          : "未读取";

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 9999,
        background: "var(--z-bg-surface)",
        border: "1px solid var(--z-border-default)",
      }}
    >
      <button
        type="button"
        onClick={onSwitchClick}
        className="z-focusable"
        style={{
          border: 0,
          background: "transparent",
          color: "var(--z-text-1)",
          fontWeight: 600,
          fontSize: "var(--z-type-control)",
          cursor: "pointer",
        }}
      >
        {roleName}
        {serverName ? ` · ${serverName}` : ""}
      </button>
      {onToggleStar && (
        <IconButton
          size="sm"
          icon="star"
          label={starred ? "取消主玩星标" : "设为主玩星标"}
          onClick={onToggleStar}
        />
      )}
      <StatusDot tone={tone} label={statusText} />
      {onQuickRefresh && (
        <IconButton
          size="sm"
          icon="refresh"
          label="原地刷新当前角色"
          onClick={onQuickRefresh}
        />
      )}
    </div>
  );
}

/** ScopedSyncControl 8 域局部增量同步面板属性。 */
export interface ScopedSyncControlProps {
  readonly selectedScopes: readonly SyncScopeId[];
  readonly onToggleScope: (scope: SyncScopeId) => void;
  readonly onTriggerSync: (scopes: readonly SyncScopeId[]) => void;
  readonly syncing?: boolean;
  readonly lastUpdatedText?: string;
}

/** 渲染按 8 大数据域勾选的局部只读增量刷新面板。 */
export function ScopedSyncControl({
  selectedScopes,
  onToggleScope,
  onTriggerSync,
  syncing = false,
  lastUpdatedText,
}: ScopedSyncControlProps) {
  const set = new Set(selectedScopes);
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontWeight: 600 }}>按域局部只读采集</span>
        {lastUpdatedText && (
          <span style={{ fontSize: 12, color: "var(--z-text-3)" }}>
            上次更新：{lastUpdatedText}
          </span>
        )}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        {EIGHT_SYNC_SCOPES.map((sc) => (
          <Checkbox
            key={sc.id}
            checked={set.has(sc.id)}
            onChange={() => onToggleScope(sc.id)}
            label={sc.label}
          />
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <Button
          size="sm"
          variant="secondary"
          disabled={syncing}
          onClick={() => onTriggerSync(EIGHT_SYNC_SCOPES.map((s) => s.id))}
        >
          全量读取 8 域
        </Button>
        <Button
          size="sm"
          variant="primary"
          loading={syncing}
          disabled={selectedScopes.length === 0}
          onClick={() => onTriggerSync(selectedScopes)}
        >
          局部刷新 ({selectedScopes.length})
        </Button>
      </div>
    </Card>
  );
}
