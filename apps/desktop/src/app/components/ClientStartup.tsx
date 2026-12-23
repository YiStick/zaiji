/** @file 在多开与通知组件挂载前恢复独立设置，读取失败保留原文件并提供重试。 */
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@zaiji/ui';
import {
  clientSettingsErrorEvent,
  flushClientSettings,
  initializeClientSettings,
} from '../../shared/preferences/client-settings';

/** 启动保护只控制何时允许应用读取及保存设置。 */
interface ClientStartupProps {
  /** 完成恢复后挂载的应用。 */
  children: ReactNode;
}

/** 恢复本机设置并展示真实错误。@param props 应用节点。@returns 加载、错误或可用应用。 */
export function ClientStartup({ children }: ClientStartupProps) {
  /** ready 隔离初次恢复；error 表示读取失败；saveError 表示已运行期间保存失败。 */
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    /** active 阻止卸载后的迟到结果。 */
    let active = true;
    void initializeClientSettings()
      .then(() => {
        if (active) setReady(true);
      })
      .catch((reason) => {
        if (active) setError(String(reason));
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  useEffect(() => {
    /** 失败提示不包含设置内容，重试时保存当前最新快照。@returns 无返回值。 */
    function failed(): void {
      setSaveError(true);
    }
    window.addEventListener(clientSettingsErrorEvent, failed);
    return () => window.removeEventListener(clientSettingsErrorEvent, failed);
  }, []);
  /** 重试原生落盘，失败时保留提示。@returns 保存任务。 */
  async function retrySave(): Promise<void> {
    try {
      await flushClientSettings();
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  }
  if (!ready)
    return (
      <main className="panel">
        {error ? (
          <div role="alert">
            <p>本机设置读取失败，原配置已保留，尚未写入默认设置。</p>
            <p>{error}</p>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setError('');
                setAttempt((value) => value + 1);
              }}
            >
              重试
            </Button>
          </div>
        ) : (
          <p role="status">正在恢复本机设置…</p>
        )}
      </main>
    );
  return (
    <>
      {saveError && (
        <div role="alert" className="error">
          设置保存失败，当前修改可能在重启后丢失。
          <Button size="sm" variant="secondary" onClick={() => void retrySave()}>
            重试保存
          </Button>
        </div>
      )}
      {children}
    </>
  );
}
