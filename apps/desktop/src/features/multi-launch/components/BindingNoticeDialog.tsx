/** @file 显示绑定一分钟扫码提醒与自动结束后的成功弹框，复用 @zaiji/ui Dialog、Button 与 UiIcon。 */
import { Button, Dialog, UiIcon } from '@zaiji/ui';

/** BindingNoticeDialog 的输入与交互契约，各字段保留业务说明。 */
interface BindingNoticeDialogProps {
  /** 已识别角色并保存绑定结果时为真，否则为一分钟扫码提醒。 */ success: boolean;
  /** 角色与中文区服组成的账号备注。 */ label: string;
  /** 用户确认后记录本轮已读。 */ dismiss: () => void;
}

/** 展示用户明确要求的模态反馈，不操作游戏中的登录界面。
 * @param props 消息类型、绑定账号和用户确认回调。
 * @returns 绑定反馈弹框。
 */
export function BindingNoticeDialog({ success, label, dismiss }: BindingNoticeDialogProps) {
  return (
    <Dialog
      open
      onClose={dismiss}
      size="sm"
      closeLabel="关闭"
      title={
        <span className="confirm-body">
          <span className="confirm-mark" aria-hidden="true">
            <UiIcon name={success ? 'check-circle' : 'info'} size="sm" />
          </span>
          <span>{success ? '账号绑定成功' : '请扫码绑定账号'}</span>
        </span>
      }
      footer={
        <Button size="sm" variant="primary" autoFocus onClick={dismiss}>
          知道了
        </Button>
      }
    >
      <p>
        {success
          ? `${label} 的绑定已保存，游戏窗口已无损保留并继续运行。现在可以在多开窗口中选择该账号。`
          : '尚未检测到有效登录角色。请在专用游戏窗口扫码并进入庭院，程序会自动完成绑定。已经扫码时，请继续进入庭院。'}
      </p>
    </Dialog>
  );
}
