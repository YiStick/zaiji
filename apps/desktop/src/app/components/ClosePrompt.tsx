/** @file 主窗口关闭时选择最小化到系统托盘或完全退出，支持记住选择并按已存偏好直达执行。 */
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Dialog, NoticeBanner } from '@zaiji/ui';
import {
  persistCloseBehavior,
  readCloseBehavior,
} from '../../features/settings/close-behavior-store';
import { clientLogger } from '../../shared/logging/client-logger';
import { useCloseRequest } from '../useCloseRequest';
import './close-prompt.css';

/**
 * 在应用外壳内挂载唯一关闭弹框；若用户已记住偏好则直接执行对应原生命令。
 * @returns 关闭方式选择弹框；未打开时返回空。
 */
export function ClosePrompt() {
  /** open 控制弹框；remember 记录本轮是否记住选择；pending 表示命令执行中；error 展示失败原因。 */
  const [open, setOpen] = useState(false);
  const [remember, setRemember] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  /** trayBtnRef 便于弹窗打开后自动聚焦推荐选项；submitting 同步阻止重复提交。 */
  const trayBtnRef = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);

  /**
   * 执行最小化或完全退出命令，按需持久化记住偏好；失败时保留/展开弹框供重试。
   * @param command 隐藏主窗口或退出整个应用的原生命令。
   * @param persistChoice 是否同步保存为默认关闭行为。
   * @returns 命令完成后的任务。
   */
  const executeClose = useCallback(
    async (
      command: 'minimize_to_tray' | 'quit_pingan_pet',
      persistChoice: boolean,
    ): Promise<void> => {
      if (submitting.current) return;
      submitting.current = true;
      setPending(true);
      setError('');
      try {
        if (persistChoice) {
          await persistCloseBehavior(command === 'minimize_to_tray' ? 'minimize' : 'quit');
        }
        if (command === 'quit_pingan_pet') {
          await clientLogger.flush().catch(() => {});
        }
        await invoke(command);
        setOpen(false);
        setRemember(false);
      } catch (reason: unknown) {
        setError(`操作未完成：${String(reason)}`);
        setOpen(true);
      } finally {
        submitting.current = false;
        setPending(false);
      }
    },
    [],
  );

  /** 响应窗口关闭请求：已有记住偏好时直接执行，否则弹出选择框。@returns 无返回值。 */
  const show = useCallback(() => {
    const saved = readCloseBehavior();
    if (saved === 'minimize') {
      void executeClose('minimize_to_tray', false);
      return;
    }
    if (saved === 'quit') {
      void executeClose('quit_pingan_pet', false);
      return;
    }
    setRemember(false);
    setError('');
    setOpen(true);
  }, [executeClose]);

  /** 展示监听失败原因。@param message 错误说明。@returns 无返回值。 */
  const failed = useCallback((message: string) => {
    setError(message);
    setOpen(true);
  }, []);

  useCloseRequest(show, failed);

  useEffect(() => {
    if (!open) return;
    trayBtnRef.current?.focus();
  }, [open]);

  /** 放弃本次关闭；命令执行中保持弹框，避免重复操作。@returns 无返回值。 */
  const cancel = useCallback((): void => {
    if (submitting.current) return;
    setOpen(false);
    setRemember(false);
    setError('');
  }, []);

  return (
    <Dialog
      open={open}
      onClose={cancel}
      title="关闭崽记"
      size="sm"
      role="dialog"
      closable={!pending}
      className="close-prompt"
      footer={
        <div className="confirm-actions">
          <Button size="sm" variant="secondary" disabled={pending} onClick={cancel}>
            取消
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={pending}
            onClick={() => void executeClose('quit_pingan_pet', remember)}
          >
            完全退出
          </Button>
          <Button
            ref={trayBtnRef}
            size="sm"
            variant="primary"
            className="close-prompt-tray"
            disabled={pending}
            loading={pending}
            onClick={() => void executeClose('minimize_to_tray', remember)}
          >
            {pending ? '正在处理…' : '最小化到系统托盘'}
          </Button>
        </div>
      }
    >
      <div className="confirm-body" aria-busy={pending}>
        <span className="confirm-mark" aria-hidden="true">
          崽
        </span>
        <div>
          <p>
            最小化到系统托盘后，崽记和已开启的桌宠会继续运行。点击任务栏右下角的崽记图标，即可恢复窗口。
          </p>
          <p className="close-prompt-note">选择完全退出，将关闭客户端和桌宠。</p>
          <div className="close-prompt-remember">
            <Checkbox
              checked={remember}
              disabled={pending}
              onChange={setRemember}
              label="记住我的选择，下次不再询问"
            />
            <span className="close-prompt-remember-hint">可在「设置 → 启动与常规」随时修改</span>
          </div>
          {error && (
            <div style={{ marginTop: 8 }}>
              <NoticeBanner tone="danger">{error}</NoticeBanner>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
