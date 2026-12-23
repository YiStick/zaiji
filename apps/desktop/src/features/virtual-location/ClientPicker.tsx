/** @file 虚拟定位的游戏窗口选择：多选下拉，并在下方显示已选窗口的当前坐标与最近结果。 */
import { Button, ChoiceMenu, UiIcon } from '@zaiji/ui';
import type { GameClient } from '../../shared/types/account-types';
import type { WindowResult } from './useVirtualLocation';
import './location-clients.css';

/** 结果前缀符号：不单靠颜色区分成功、需注意和失败。 */
const RESULT_MARK = { good: '✓ ', warn: '! ', bad: '✕ ' } as const;

/** 选择器输入：窗口、勾选状态、结果与操作回调。 */
interface ClientPickerProps {
  /** 检测到的游戏窗口。 */
  readonly clients: readonly GameClient[];
  /** 已勾选的进程编号。 */
  readonly selected: readonly number[];
  /** 各窗口最近一次结果文案。 */
  readonly results: Readonly<Record<number, WindowResult>>;
  /** 各窗口游戏内当前坐标文本（纬度, 经度），未读取时没有记录。 */
  readonly current: Readonly<Record<number, string>>;
  /** 操作进行中或不在桌面客户端时禁用。 */
  readonly disabled: boolean;
  /** 用新的完整勾选结果替换当前选择。 */
  readonly onSelect: (pids: number[]) => void;
  /** 刷新窗口列表并重新读取已选窗口的坐标。 */
  readonly onRefresh: () => void;
}

/** 窗口展示名：有标题用标题，否则用“游戏客户端”。 */
const clientName = (client: GameClient): string => client.window_title ?? '游戏客户端';

/** 渲染窗口多选下拉与已选窗口状态。@param props 窗口、勾选和回调。@returns 选择区。 */
export function ClientPicker({
  clients,
  selected,
  results,
  current,
  disabled,
  onSelect,
  onRefresh,
}: ClientPickerProps) {
  const chosen = clients.filter((client) => selected.includes(client.pid));
  return (
    <div className="location-clients">
      <div className="location-clients-head">
        <span>游戏窗口（共 {clients.length} 个）</span>
        <Button
          size="sm"
          variant="secondary"
          leadingIcon={<UiIcon name="refresh" size="xs" />}
          onClick={onRefresh}
          disabled={disabled}
        >
          刷新窗口
        </Button>
      </div>
      <ChoiceMenu
        multiple
        showBatchActions
        ariaLabel="游戏窗口"
        placeholder="选择要应用的窗口（可多选）"
        emptyText="未检测到游戏窗口"
        disabled={disabled}
        options={clients.map((client) => ({
          value: String(client.pid),
          label: clientName(client),
          description: `PID ${client.pid}`,
        }))}
        values={selected.map(String)}
        onValuesChange={(values) => onSelect(values.map(Number))}
      />
      {chosen.length > 0 && (
        <ul className="location-client-status" aria-label="已选窗口状态">
          {chosen.map((client) => {
            const result = results[client.pid];
            return (
              <li key={client.pid}>
                <strong>{clientName(client)}</strong>
                <small>
                  PID {client.pid} · 当前坐标 {current[client.pid] ?? '未读取'}
                </small>
                {result && (
                  <small className={`location-result--${result.tone}`}>
                    {RESULT_MARK[result.tone]}
                    {result.text}
                  </small>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
