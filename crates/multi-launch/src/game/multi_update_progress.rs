// 识别本次游戏启动的 PatchCloud 阶段，只消费完整日志行，输出更新判断。

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(super) enum Progress {
    // 尚未得到完整的补丁检查结果。
    #[default]
    Checking,
    // 游戏已发现待下载或应用的内容。
    Updating,
    // 游戏确认本轮没有待应用的更新。
    Current,
    // 本轮实际更新过，并已完成补丁重载。
    Updated,
    // 游戏报告的预载失败码。
    Failed(i32),
}

#[derive(Default)]
pub(super) struct PatchProgress {
    // 只接收进入 PatchCloud 后的本次启动记录。
    started: bool,
    // 是否发现有效的下载或补丁应用，不能用预载启动本身判断。
    changed: bool,
    // 官方明确跳过资源下载。
    skipped: bool,
    // 预载成功后还须完成重载、退出补丁界面并通过后续引擎更新检查。
    preloaded: bool,
    reloaded: bool,
    panel_closed: bool,
    progress: Progress,
}

impl PatchProgress {
    /// line 为本次新写入的完整游戏日志行，不记录其中的路径、账号或其他原文。
    pub(super) fn observe(&mut self, line: &[u8]) {
        // line 可能包含非 UTF-8 文本，补丁信号使用固定的 ASCII 字段。
        let line = String::from_utf8_lossy(line);
        let Some((_, message)) = line.split_once("] ") else {
            return;
        };
        let message = message.trim();
        let message = message.strip_prefix("M ").unwrap_or(message);
        if message == "[PatchCloud] start patch" {
            self.started = true;
            self.skipped = false;
            self.preloaded = false;
            self.reloaded = false;
            self.panel_closed = false;
            return;
        }
        if !self.started
            || matches!(
                self.progress,
                Progress::Current | Progress::Updated | Progress::Failed(_)
            )
        {
            return;
        }
        if message == "download res is zero, so skip" {
            self.skipped = true;
        } else if applies_content(message) {
            self.changed = true;
            self.progress = Progress::Updating;
        } else if let Some(code) = number_after(
            message,
            "[PatchCloud] preload download finished, error_code: ",
        ) {
            if code == 0 {
                self.preloaded = true;
            } else {
                self.progress = Progress::Failed(code);
            }
        } else if message == "[PatchCloud] reload end" && self.preloaded {
            self.reloaded = true;
        } else if message == "[PatchCloud] panel close first" && self.reloaded {
            // 补丁界面关闭后游戏还会检查 Windows 引擎版本，不能在此处提前放行或关闭首窗。
            self.panel_closed = true;
        } else if self.panel_closed && entered_login_ui(message) {
            if self.changed {
                self.progress = Progress::Updated;
            } else if self.skipped {
                self.progress = Progress::Current;
            }
        }
    }

    /// 返回截至最近完整日志行的状态。
    pub(super) fn progress(&self) -> Progress {
        self.progress
    }
}

/// message 为退出补丁界面后的日志正文；进入界面管理器证明引擎版本检查已通过。
fn entered_login_ui(message: &str) -> bool {
    message.starts_with("[UIManager] openUI ")
}

/// message 为游戏日志正文，已选非负补丁编号、实际下载量或补丁包下载才表示内容更新。
fn applies_content(message: &str) -> bool {
    message.starts_with("start download_npk: ")
        || number_after(message, "[PatchCloud] select preload_idx:").is_some_and(|index| index >= 0)
        || (message.starts_with("[GAME] StaticPatcher download, finish!")
            && positive_bytes(message, "total_bytes: "))
        || (message.starts_with("[GAME] dynamic_preloader: preload finish!")
            && positive_bytes(message, "downloaded: "))
}

/// message 为日志正文，prefix 是固定字段开头。读取有符号编号或失败码。
fn number_after(message: &str, prefix: &str) -> Option<i32> {
    message
        .strip_prefix(prefix)?
        .split([',', ' '])
        .next()?
        .parse()
        .ok()
}

/// message 为已知的下载汇总，field 是字节数字段，零字节不算资源更新。
fn positive_bytes(message: &str, field: &str) -> bool {
    message
        .split_once(field)
        .and_then(|(_, tail)| tail.split([',', ' ']).next())
        .and_then(|bytes| bytes.parse::<u64>().ok())
        .is_some_and(|bytes| bytes > 0)
}
