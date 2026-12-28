//! 纯 Win32 单实例插件单元测试：覆盖存量协议命名、跨权限互斥量错误码判定、双格式解码及超限拒绝。

use super::protocol::{
    MAX_COPYDATA_BYTES, WMCOPYDATA_LEGACY_PIPE, WMCOPYDATA_NUL, decode_copydata_payload,
    encode_wide, is_existing_instance_mutex_error, protocol_names,
};
use windows_sys::Win32::Foundation::{
    ERROR_ACCESS_DENIED, ERROR_ALREADY_EXISTS, ERROR_INVALID_NAME,
};

#[test]
fn protocol_names_and_mutex_errors_cover_same_and_cross_integrity_instances() {
    let (cls, win, mtx) = protocol_names("com.zaiji.desktop");
    assert_eq!(cls, "com.zaiji.desktop-sic");
    assert_eq!(win, "com.zaiji.desktop-siw");
    assert_eq!(mtx, "com.zaiji.desktop-sim");

    let wide = encode_wide(&mtx);
    assert_eq!(wide.last().copied(), Some(0));
    assert_eq!(wide.len(), "com.zaiji.desktop-sim".len() + 1);

    assert!(is_existing_instance_mutex_error(ERROR_ALREADY_EXISTS));
    assert!(is_existing_instance_mutex_error(ERROR_ACCESS_DENIED));
    assert!(!is_existing_instance_mutex_error(0));
    assert!(!is_existing_instance_mutex_error(ERROR_INVALID_NAME));
}

#[test]
fn decode_copydata_supports_nul_and_legacy_pipe_formats_and_rejects_invalid() {
    let nul_payload = b"F:\\Games\\Zaiji\0C:\\Program Files\\Zaiji\\Zaiji.exe\0--minimized";
    let (cwd, args) =
        decode_copydata_payload(WMCOPYDATA_NUL, nul_payload).expect("NUL 协议应解码成功");
    assert_eq!(cwd, r"F:\Games\Zaiji");
    assert_eq!(
        args,
        vec![r"C:\Program Files\Zaiji\Zaiji.exe", "--minimized"]
    );

    let legacy_payload = b"D:\\Zaiji|D:\\Zaiji\\Zaiji.exe|--flag\0trailing-garbage";
    let (legacy_cwd, legacy_args) = decode_copydata_payload(WMCOPYDATA_LEGACY_PIPE, legacy_payload)
        .expect("旧版管道协议应兼容");
    assert_eq!(legacy_cwd, r"D:\Zaiji");
    assert_eq!(legacy_args, vec![r"D:\Zaiji\Zaiji.exe", "--flag"]);

    assert!(decode_copydata_payload(9999, nul_payload).is_none());
    let oversized = vec![b'a'; MAX_COPYDATA_BYTES + 1];
    assert!(decode_copydata_payload(WMCOPYDATA_NUL, &oversized).is_none());
}
