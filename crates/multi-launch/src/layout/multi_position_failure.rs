// 位置失败保留数值和固定原因码，绝不保存句柄、PID、账号、绝对屏幕坐标或路径。
use serde::Serialize;

#[derive(Clone, Debug, Serialize)]
pub struct PositionSnapshot {
    // 最后一次真实客户区及可见尺寸；位移均为当前值减目标值。
    pub client: [i32; 2],
    pub visible_size: [i32; 2],
    pub visible_delta: [i32; 2],
    pub outer_delta: [i32; 2],
    pub size_delta: [i32; 2],
    // 仅在本次Windows API明确失败时保存系统码，业务超时不读取残留LastError。
    pub os_error: Option<i32>,
}

#[derive(Clone, Debug, Serialize)]
pub struct PositionFailureReport {
    // code为已知阶段原因；samples最多50个，顺序与本轮请求一致。
    pub code: &'static str,
    pub samples: Vec<PositionSnapshot>,
}

#[derive(Debug)]
pub struct PositionFailure {
    // message仅在本次界面反馈；持久化使用report白名单。
    pub message: String,
    pub report: PositionFailureReport,
}

impl From<String> for PositionFailure {
    /// 计划核验失败没有系统码和物理样本，不伪造为移动超时。
    fn from(message: String) -> Self {
        Self {
            message,
            report: PositionFailureReport {
                code: "position-prepare",
                samples: Vec::new(),
            },
        }
    }
}
impl From<&str> for PositionFailure {
    /// 固定计划校验文字沿用同一缺失样本语义。
    fn from(message: &str) -> Self {
        message.to_owned().into()
    }
}
impl From<PositionFailure> for String {
    /// 保留已有手动排列接口的用户错误协议。
    fn from(failure: PositionFailure) -> Self {
        failure.message
    }
}
