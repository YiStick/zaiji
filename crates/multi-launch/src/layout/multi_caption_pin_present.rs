// 将 32 位预乘 BGRA 像素缓冲通过 UpdateLayeredWindow(ULW_ALPHA) 原子提交给分层图钉窗口。
use windows_sys::Win32::{
    Foundation::{HWND, POINT, RECT, SIZE},
    Graphics::Gdi::{
        AC_SRC_ALPHA, AC_SRC_OVER, BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BLENDFUNCTION,
        CreateCompatibleDC, CreateDIBSection, DIB_RGB_COLORS, DeleteDC, DeleteObject, GetDC,
        HBITMAP, HDC, HGDIOBJ, ReleaseDC, SelectObject,
    },
    UI::WindowsAndMessaging::{ULW_ALPHA, UpdateLayeredWindow},
};

/// RAII 封装单次透明提交期间申请的屏幕 DC、内存 DC、DIB 位图及原位图句柄，确保零 GDI 泄漏。
struct LayeredGdi {
    /// 桌面屏幕设备上下文。
    screen_dc: HDC,
    /// 与屏幕兼容的内存设备上下文。
    mem_dc: HDC,
    /// 32 位预乘 BGRA DIB 位图句柄。
    bitmap: HBITMAP,
    /// 选入新位图前内存 DC 原有的位图句柄，释放前必须先还原选中。
    previous: HGDIOBJ,
}

impl Drop for LayeredGdi {
    fn drop(&mut self) {
        // SAFETY: 按“还原选中 -> 删除位图 -> 删除内存 DC -> 释放屏幕 DC”的逆序回收全部 GDI 对象。
        unsafe {
            if !self.previous.is_null() && !self.mem_dc.is_null() {
                SelectObject(self.mem_dc, self.previous);
            }
            if !self.bitmap.is_null() {
                DeleteObject(self.bitmap);
            }
            if !self.mem_dc.is_null() {
                DeleteDC(self.mem_dc);
            }
            if !self.screen_dc.is_null() {
                ReleaseDC(std::ptr::null_mut(), self.screen_dc);
            }
        }
    }
}

/// 将预乘 BGRA 像素缓冲连同物理屏幕位置与尺寸原子提交给 WS_EX_LAYERED 浮层窗口。
pub(crate) fn present_pin_window(hwnd: HWND, rect: &RECT, pixels: &[u8]) -> Result<(), String> {
    // width、height 为浮层物理像素宽高，需与 pixels 长度严格一致。
    let width = rect.right - rect.left;
    let height = rect.bottom - rect.top;
    if width <= 0 || height <= 0 || pixels.len() != (width as usize) * (height as usize) * 4 {
        return Err("图钉位图尺寸与像素缓冲区长度不匹配。".into());
    }
    // SAFETY: GetDC(NULL) 获取桌面屏幕 DC，由 LayeredGdi 析构统一释放。
    let screen_dc = unsafe { GetDC(std::ptr::null_mut()) };
    if screen_dc.is_null() {
        return Err("无法获取屏幕设备上下文。".into());
    }
    let mut gdi = LayeredGdi {
        screen_dc,
        mem_dc: std::ptr::null_mut(),
        bitmap: std::ptr::null_mut(),
        previous: std::ptr::null_mut(),
    };
    gdi.mem_dc = unsafe { CreateCompatibleDC(gdi.screen_dc) };
    if gdi.mem_dc.is_null() {
        return Err("无法创建内存设备上下文。".into());
    }
    // bmi 描述 top-down 32 位 BGRA DIB，负高度表示首行对应图像顶部。
    let bmi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            biHeight: -height,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB,
            ..Default::default()
        },
        ..Default::default()
    };
    // bits 接收系统分配的连续 DIB 像素内存首地址。
    let mut bits: *mut std::ffi::c_void = std::ptr::null_mut();
    // SAFETY: bmi 与 bits 地址在同步调用期间有效，CreateDIBSection 成功时返回可写像素内存。
    gdi.bitmap = unsafe {
        CreateDIBSection(
            gdi.mem_dc,
            &bmi,
            DIB_RGB_COLORS,
            &mut bits,
            std::ptr::null_mut(),
            0,
        )
    };
    if gdi.bitmap.is_null() || bits.is_null() {
        return Err("无法创建 32 位透明图钉 DIB 位图。".into());
    }
    // SAFETY: bits 容量等于 width * height * 4，与 pixels 长度一致且区域互不重叠。
    unsafe {
        std::ptr::copy_nonoverlapping(pixels.as_ptr(), bits.cast::<u8>(), pixels.len());
    }
    gdi.previous = unsafe { SelectObject(gdi.mem_dc, gdi.bitmap) };
    if gdi.previous.is_null() {
        return Err("无法将透明图钉位图选入内存设备上下文。".into());
    }
    // dst、size、src、blend 描述物理目标坐标、尺寸与每像素预乘透明混合模式。
    let dst = POINT {
        x: rect.left,
        y: rect.top,
    };
    let size = SIZE {
        cx: width,
        cy: height,
    };
    let src = POINT { x: 0, y: 0 };
    let blend = BLENDFUNCTION {
        BlendOp: AC_SRC_OVER as u8,
        BlendFlags: 0,
        SourceConstantAlpha: 255,
        AlphaFormat: AC_SRC_ALPHA as u8,
    };
    // SAFETY: hwnd 为当前线程拥有的分层浮窗，所有结构体指针在调用期间有效。
    let ok = unsafe {
        UpdateLayeredWindow(
            hwnd,
            gdi.screen_dc,
            &dst,
            &size,
            gdi.mem_dc,
            &src,
            0,
            &blend,
            ULW_ALPHA,
        )
    };
    if ok == 0 {
        return Err(std::io::Error::last_os_error().to_string());
    }
    Ok(())
}
