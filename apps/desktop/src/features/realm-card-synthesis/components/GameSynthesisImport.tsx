/** @file 在本机解析并保存游戏方案码，失败时保留文本供用户修正。 */
import { useId, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Button, Dialog, NoticeBanner, Textarea } from '@zaiji/ui';
import { MAX_SYNTHESIS_CODE_LENGTH } from '../model/game-synthesis-code';

/** 导入弹框只处理一次当前角色的输入。 */
interface GameSynthesisImportProps {
  /** 已有清单时说明会更新该角色的导入记录。 */
  readonly replacing: boolean;
  /** 校验并保存方案码，失败时抛出具体错误。 */
  readonly onSave: (input: string) => void;
  /** 关闭本次导入。 */
  readonly onClose: () => void;
}

/** 展示本地导入操作。@param props 保存流程和现有记录状态。@returns 标准方案码输入弹框。 */
export function GameSynthesisImport({ replacing, onSave, onClose }: GameSynthesisImportProps) {
  /** input 与 error 保存本次草稿和校验结果，成功后随弹框一起卸载。 */
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  /** inputId 和 errorId 标记输入与其错误说明。 */
  const inputId = useId();
  const errorId = useId();

  /** 更新方案码草稿。@param event 文本输入。@returns 无；修改后清除此前的校验错误。 */
  function handleInputChange(event: ChangeEvent<HTMLTextAreaElement>): void {
    setInput(event.target.value);
    setError('');
  }

  /** 提交当前文本。@returns 无；解析或存储异常留在弹框内处理。 */
  function handleSave(): void {
    try {
      onSave(input);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法导入此方案码。');
    }
  }

  return (
    <Dialog
      open
      title="导入游戏方案"
      closeLabel="关闭"
      onClose={onClose}
      footer={
        <Button size="sm" variant="primary" disabled={!input.trim()} onClick={handleSave}>
          {replacing ? '更新本地方案' : '保存游戏方案'}
        </Button>
      }
    >
      <div className="synthesis-import">
        <p>在游戏的结界卡合成方案页分享你要核对的方案，再粘贴完整方案码。</p>
        <label htmlFor={inputId}>方案码</label>
        <Textarea
          id={inputId}
          value={input}
          maxLength={MAX_SYNTHESIS_CODE_LENGTH}
          onChange={handleInputChange}
          invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          rows={5}
        />
        {replacing && <p>本次导入会更新当前角色的本地方案清单。</p>}
        {error && (
          <div id={errorId}>
            <NoticeBanner tone="danger">{error}</NoticeBanner>
          </div>
        )}
      </div>
    </Dialog>
  );
}
