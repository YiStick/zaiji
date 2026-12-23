/** @file 主窗口顶部的一次性桌宠启动提示条，委托 @zaiji/ui NoticeBanner 与 Button 温和引导。 */
import { useEffect, useState } from 'react';
import { Button, NoticeBanner } from '@zaiji/ui';
import { takePetStartupNotice } from '../../features/desktop-pet/services/pet-bridge';
import './pet-startup-notice.css';

/** PetStartupNotice 的输入契约。 */
interface PetStartupNoticeProps {
  /** 点击「前往桌崽页」后的导航回调。 */
  readonly onOpenDesktopPet: () => void;
}

/**
 * 挂载时从后端领取一次性启动提示，有内容时在主界面顶部以 2.0 语义横幅温和提示。
 * @param props 跳转桌崽页的导航回调。
 * @returns 提示条节点或空。
 */
export function PetStartupNotice({ onOpenDesktopPet }: PetStartupNoticeProps) {
  /** notice 保存后端下发的一次性中文提示，用户确认或跳转后清空。 */
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    /** active 防止组件卸载后回写状态。 */
    let active = true;
    void takePetStartupNotice()
      .then((message) => {
        if (active && message) setNotice(message);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!notice) return null;

  return (
    <aside className="pet-startup-notice" role="status" aria-label="桌崽提示">
      <NoticeBanner
        tone="info"
        action={
          <div className="pet-startup-notice-actions">
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setNotice(null);
                onOpenDesktopPet();
              }}
            >
              前往桌崽页
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setNotice(null)}>
              知道了
            </Button>
          </div>
        }
      >
        {notice}
      </NoticeBanner>
    </aside>
  );
}
