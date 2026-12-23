/** @file 根据原生绑定状态显示一次性提醒，登录后自动撤下过期扫码提醒。 */
import { readClientSetting, writeClientSetting } from '../../../shared/preferences/client-settings';
import { useEffect, useState } from 'react';
import type { MultiAccount } from '../model/multi-account-types';
import { BindingNoticeDialog } from './BindingNoticeDialog';

/** 本机已确认的提醒标识，只记录事件编号，不保存登录资料。 */
const feedbackKey = 'zaiji-binding-feedback-v1';

/** 读取最近确认的通知，损坏时只重置通知已读状态。
 * @returns 最多一百条已读标识。
 */
function loadSeen(): string[] {
  try {
    /** 外部本地存储使用前检查结构。 */
    const raw: unknown = JSON.parse(readClientSetting(feedbackKey) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter((value): value is string => typeof value === 'string').slice(-100)
      : [];
  } catch {
    return [];
  }
}

/** BindingFeedback 的输入与交互契约，各字段保留业务说明。 */
interface BindingFeedbackProps {
  /** 由原生事件及轮询刷新的真实状态。 */ accounts: MultiAccount[];
  /** 首次账号档案读取完成后才区分历史结果与本次变化。 */ ready?: boolean;
}

/** 成功反馈优先于过期提醒，绑定窗口关闭后仍能显示保存结果。
 * @param props 原生账号档案列表。
 * @returns 待确认的模态消息或空内容。
 */
export function BindingFeedback({ accounts, ready = true }: BindingFeedbackProps) {
  /** 在刷新或切换页面后仍保留本轮用户已确认的消息。 */
  const [seen, setSeen] = useState(loadSeen);
  /** restoredCompleted 只记录首批恢复时已结束的绑定，避免已读缓存缺失时重播旧通知。 */
  const [restoredCompleted, setRestoredCompleted] = useState<string[] | null>(null);
  useEffect(() => {
    if (!ready || restoredCompleted !== null) return;
    setRestoredCompleted(
      accounts.flatMap((account) =>
        account.binding_verified && account.binding_closed && account.binding_window_id
          ? [account.binding_window_id]
          : [],
      ),
    );
  }, [accounts, ready, restoredCompleted]);
  const completed = accounts.find(
    (account) =>
      restoredCompleted !== null &&
      account.binding_window_id &&
      account.binding_verified &&
      account.binding_closed &&
      !restoredCompleted.includes(account.binding_window_id) &&
      !seen.includes(`success:${account.binding_window_id}`),
  );
  const reminder = accounts.find(
    (account) =>
      account.binding_window_id &&
      account.running &&
      account.binding_reminded &&
      !account.binding_logged_in &&
      !account.binding_verified &&
      !account.binding_error &&
      !seen.includes(`reminder:${account.binding_window_id}`),
  );
  const account = completed ?? reminder;
  if (!ready || !account) return null;
  /** 不同消息类型分别已读，确认扫码提醒不会吞掉稍后的成功提示。 */
  const key = `${completed ? 'success' : 'reminder'}:${account.binding_window_id}`;
  return (
    <BindingNoticeDialog
      key={key}
      label={account.label}
      success={Boolean(completed)}
      dismiss={() => {
        /** 先更新会话内状态，存储不可用时仍允许用户关闭弹框。 */
        const next = [...seen, key].slice(-100);
        setSeen(next);
        try {
          writeClientSetting(feedbackKey, JSON.stringify(next));
        } catch {
          /* 本次会话仍保持已读。 */
        }
      }}
    />
  );
}
