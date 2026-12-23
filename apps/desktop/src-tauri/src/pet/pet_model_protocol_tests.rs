// 验证 petmodel:// 路径解析、MIME 识别与路径穿越/扩展名白名单拦截。
use super::{content_type_for, resolve_model_file};
use std::{
    fs,
    path::Path,
    sync::atomic::{AtomicU64, Ordering},
};

// 并发单元测试目录序号，避免临时路径冲突。
static SEQ: AtomicU64 = AtomicU64::new(0);

#[test]
fn resolves_valid_assets_and_blocks_traversal_and_bad_extensions() {
    // root 为隔离的模型根目录，model_dir 模拟单个已安装式神目录。
    let root = std::env::temp_dir().join(format!(
        "zaiji-petmodel-proto-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    let model_dir = root.join("ootengu");
    fs::create_dir_all(model_dir.join("backdrop")).unwrap();
    fs::write(model_dir.join("ootengu.glb"), b"glTF").unwrap();
    fs::write(model_dir.join("backdrop/moon.png"), b"PNG").unwrap();
    fs::write(model_dir.join("evil.html"), b"<script>").unwrap();
    fs::write(root.join("secret.json"), b"{}").unwrap();

    assert!(resolve_model_file(&root, "/ootengu/ootengu.glb").is_ok());
    assert!(resolve_model_file(&root, "/ootengu/backdrop/moon.png").is_ok());
    assert_eq!(
        content_type_for(Path::new("a.glb")),
        Some("model/gltf-binary")
    );
    assert_eq!(content_type_for(Path::new("a.html")), None);

    // 拦截路径穿越、绝对盘符、隐藏目录、编码片段与不允许扩展名。
    for bad in [
        "/ootengu/../secret.json",
        "/../secret.json",
        "/.staging/ootengu.glb",
        "/ootengu/..\\secret.json",
        "/ootengu/C:/Windows/win.ini",
        "/ootengu/%2e%2e/secret.json",
        "/ootengu/evil.html",
        "/UpperCase/ootengu.glb",
    ] {
        assert!(
            resolve_model_file(&root, bad).is_err(),
            "非法路径不应放行：{bad}"
        );
    }
    let _ = fs::remove_dir_all(&root);
}
