// 统一物理工作区边界：零边距允许左右和底部细边框越界，标题栏始终留在工作区。
use crate::multi_layout_math::FrameInsets;
use windows_sys::Win32::Foundation::RECT;

/// 返回横纵坐标闭区间；使用宽整数计算，非法或容纳不下时拒绝移动。
pub fn limits(
    work: RECT,
    width: i32,
    height: i32,
    frame: FrameInsets,
    margin: i32,
) -> Option<(i32, i32, i32, i32)> {
    if width <= 0 || height <= 0 || margin < 0 {
        return None;
    }
    // 只有无间距贴边可以隐藏细边框，不能隐藏标题栏或客户区。
    let edges = if margin == 0 {
        frame
    } else {
        FrameInsets::default()
    };
    let left = i64::from(work.left) + i64::from(margin) - i64::from(edges.left);
    let top = i64::from(work.top) + i64::from(margin);
    let right =
        i64::from(work.right) - i64::from(margin) - i64::from(width) + i64::from(edges.right);
    let bottom =
        i64::from(work.bottom) - i64::from(margin) - i64::from(height) + i64::from(edges.bottom);
    if left > right || top > bottom {
        return None;
    }
    Some((
        left.try_into().ok()?,
        right.try_into().ok()?,
        top.try_into().ok()?,
        bottom.try_into().ok()?,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bottom_border_and_full_width_share_the_same_limits() {
        let work = RECT {
            left: 0,
            top: 0,
            right: 3840,
            bottom: 2088,
        };
        let frame = FrameInsets {
            left: 2,
            right: 2,
            bottom: 2,
            top: 2,
        };
        assert_eq!(limits(work, 1284, 767, frame, 0), Some((-2, 2558, 0, 1323)));
        assert_eq!(limits(work, 3844, 2090, frame, 0), Some((-2, -2, 0, 0)));
        assert!(limits(work, 3845, 2090, frame, 0).is_none());
        assert!(limits(work, 3844, 2090, frame, 1).is_none());
    }

    #[test]
    fn negative_monitors_and_overflow_are_checked() {
        let work = RECT {
            left: -3840,
            top: -2088,
            right: 0,
            bottom: 0,
        };
        assert_eq!(
            limits(work, 1280, 720, FrameInsets::default(), 0),
            Some((-3840, -1280, -2088, -720))
        );
        let invalid = RECT {
            left: i32::MIN,
            ..work
        };
        assert!(
            limits(
                invalid,
                1280,
                720,
                FrameInsets {
                    left: 2,
                    ..Default::default()
                },
                0
            )
            .is_none()
        );
    }
}
