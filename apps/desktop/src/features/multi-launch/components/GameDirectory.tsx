/** @file 展示当前安装目录，并在弹框内通过系统选择器修改。 */
import { useState } from 'react';
import { Button, Input } from '@zaiji/ui';
import { MultiSetupDialog } from './MultiSetupDialog';

/** GameDirectory 的输入与交互契约，各字段保留业务说明。 */
interface GameDirectoryProps {
  /** 保存的游戏根目录。 */ root: string;
  /** 运行或批量操作时禁止切换安装目录。 */ disabled: boolean;
  /** 选择与校验进行中时锁定弹框关闭。 */ choosing: boolean;
  /** 常驻页面当前是否可见。 */ active: boolean;
  /** 打开系统目录选择器并校验所选路径。 */ onChoose: () => Promise<void>;
}

/** 展示已保存目录，修改目录仍调用系统目录选择器。
 * @param props 当前目录、运行锁定状态和目录选择回调。
 * @returns 目录摘要与选择操作弹框。
 */
export function GameDirectory({ root, disabled, choosing, active, onChoose }: GameDirectoryProps) {
  /** error 只关联本弹框中的选择与校验，发生问题时紧邻目录字段。 */
  const [error, setError] = useState('');
  /** 提交目录选择。@returns 原生选择和校验任务。 */
  async function selectDirectory(): Promise<void> {
    setError('');
    try {
      await onChoose();
    } catch (reason) {
      setError(`选择目录失败：${String(reason)}`);
    }
  }
  return (
    <MultiSetupDialog
      title="游戏目录"
      summary={root || '请选择阴阳师安装目录'}
      status={root ? '已就绪' : undefined}
      active={active}
      busy={choosing}
    >
      <div className="multi-directory">
        <label>
          游戏根目录
          <Input
            value={root}
            readOnly
            controlSize="sm"
            placeholder="请选择阴阳师安装目录"
            title={root}
          />
        </label>
        <Button
          variant="secondary"
          size="sm"
          disabled={disabled}
          onClick={() => void selectDirectory()}
        >
          {choosing ? '正在选择…' : '选择目录'}
        </Button>
      </div>
      {disabled && !choosing && <p>游戏窗口关闭且操作完成后可修改目录。</p>}
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
    </MultiSetupDialog>
  );
}
