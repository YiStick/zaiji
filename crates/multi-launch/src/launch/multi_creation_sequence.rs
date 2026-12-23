// 创建顺序与取消核心：先实时检查是否运行，再按组等候并逐窗登记，部分失败不抹掉此前成功。
use crate::{
    multi_creation_protocol::{CreatedEntry, CreationFailure, CreationProgress, CreationReport},
    multi_launch::LaunchResult,
};
use std::sync::atomic::{AtomicBool, Ordering};
pub trait Creator {
    /// 当前配置已运行时返回核实的原PID，未知状态明确失败。
    fn existing(&mut self, index: usize) -> Result<Option<u32>, String>;
    /// 完成身份登记及必要的首窗检查；已更新并关闭时要求结束整轮启动。
    fn create(&mut self, index: usize) -> Result<LaunchResult, String>;
    /// 进度不能宣告游戏已就绪，外部通知失败不能撤销真实创建结果。
    fn progress(&mut self, value: CreationProgress);
    /// 每片最长20ms，仅用于显式组间延迟。
    fn sleep(&mut self, milliseconds: u64);
}
/// count/group/stagger已校验；cancel只阻止之后的创建，不终止已创建游戏。
pub fn run(
    creator: &mut impl Creator,
    count: usize,
    group: usize,
    stagger: u64,
    cancel: &AtomicBool,
) -> CreationReport {
    let mut report = CreationReport::default();
    let mut created = 0;
    for index in 0..count {
        if cancel.load(Ordering::Acquire) {
            report.cancelled = true;
            break;
        }
        creator.progress(CreationProgress {
            slot: index + 1,
            created,
            update: None,
        });
        let result = (|| {
            if let Some(pid) = creator.existing(index)? {
                return Ok(Some((LaunchResult::Started(pid), false)));
            }
            if created > 0 && created % group == 0 {
                let mut remaining = stagger;
                while remaining > 0 && !cancel.load(Ordering::Acquire) {
                    let amount = remaining.min(20);
                    creator.sleep(amount);
                    remaining -= amount;
                }
            }
            if cancel.load(Ordering::Acquire) {
                return Ok(None);
            }
            creator.create(index).map(|result| Some((result, true)))
        })();
        match result {
            Ok(None) => {
                report.cancelled = true;
                break;
            }
            Ok(Some((LaunchResult::Updated { .. }, _))) => {
                report.restart_required = true;
                break;
            }
            Ok(Some((LaunchResult::Started(pid), fresh))) => {
                created += usize::from(fresh);
                report.entries.push(CreatedEntry {
                    slot: index + 1,
                    pid,
                    created: fresh,
                });
                creator.progress(CreationProgress {
                    slot: index + 1,
                    created,
                    update: None,
                });
            }
            Err(error) => {
                report.failure = Some(CreationFailure {
                    slot: index + 1,
                    error,
                });
                break;
            }
        }
    }
    report
}
