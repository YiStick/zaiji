// 回归启动尺寸预设的字段定位、未知格式回退、独立目录备份及幂等性，不访问真实游戏。
use super::*;
use std::time::{SystemTime, UNIX_EPOCH};

// fixture 保留真实字段结构和换行，其他内容使用公开的虚拟占位。
const FIXTURE: &str = "\u{feff}<ppg3d>\r\n<!-- WindowClientWidth='999' -->\r\n<client ResourceRoot='.\\res' WindowClientHeight = \"640\" WindowClientWidth = '1136'>\r\n<uis/>\r\n</client>\r\n<render Value='keep'/>\r\n</ppg3d>\r\n";

// 返回与启动后精确确认一致的像素设置。
fn size() -> LaunchSize {
    LaunchSize {
        width: 1280,
        height: 720,
    }
}

#[test]
fn replaces_only_two_numeric_values_and_preserves_the_original_document() {
    let updated = xml::rewrite(FIXTURE, size()).unwrap();
    assert_eq!(
        updated,
        FIXTURE
            .replace("\"640\"", "\"720\"")
            .replace("'1136'", "'1280'")
    );
    assert_eq!(xml::rewrite(&updated, size()).unwrap(), updated);
    assert_eq!(
        xml::rewrite(
            "<ppg3d><client WindowClientWidth='1136' WindowClientHeight='640'/></ppg3d>",
            size()
        )
        .unwrap(),
        "<ppg3d><client WindowClientWidth='1280' WindowClientHeight='720'/></ppg3d>"
    );
}

#[test]
fn unsupported_or_ambiguous_documents_are_never_rewritten() {
    for text in [
        "<ppg3d><client WindowClientWidth='1136'/></ppg3d>",
        "<ppg3d><client WindowClientWidth='x' WindowClientHeight='640'/></ppg3d>",
        "<ppg3d><client WindowClientWidth='1136' WindowClientWidth='1000' WindowClientHeight='640'/></ppg3d>",
        "<ppg3d><module><client WindowClientWidth='1136' WindowClientHeight='640'/></module></ppg3d>",
        "<ppg3d><client WindowClientWidth='1136' WindowClientHeight='640'/><client WindowClientWidth='1136' WindowClientHeight='640'/></ppg3d>",
        "<ppg3d><client WindowClientWidth='1136' WindowClientHeight='640'></ppg3d>",
        "<ppg3d><client WindowClientWidth='1136' WindowClientHeight='640'/>",
        "<ppg3d><client WindowClientWidth='1136' WindowClientHeight='640'/></ppg3d><other/>",
        "<!DOCTYPE ppg3d><ppg3d><client WindowClientWidth='1136' WindowClientHeight='640'/></ppg3d>",
        "<?xml version='1.0' encoding='GBK'?><ppg3d><client WindowClientWidth='1136' WindowClientHeight='640'/></ppg3d>",
    ] {
        assert!(xml::rewrite(text, size()).is_none(), "{text}");
    }
}

#[test]
fn prepares_each_instance_independently_and_reuses_unchanged_sizes() {
    // root 只包含本测试新建的虚拟游戏、常规实例及账号实例，清理不涉及外部目录。
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!("launch-size-{}-{stamp}", std::process::id()));
    fs::create_dir(&root).unwrap();
    fs::write(root.join("neox.xml"), FIXTURE).unwrap();
    for name in ["ordinary", "account"] {
        let instance = root.join(name);
        fs::create_dir(&instance).unwrap();
        fs::write(instance.join("neox.xml"), FIXTURE).unwrap();
        assert!(!apply(&instance, None).unwrap());
        assert!(apply(&instance, Some(size())).unwrap());
        let expected = xml::rewrite(FIXTURE, size()).unwrap();
        assert_eq!(
            fs::read_to_string(instance.join("neox.xml")).unwrap(),
            expected
        );
        assert_eq!(
            fs::read_dir(instance.join(".update-backups"))
                .unwrap()
                .count(),
            1
        );
        assert!(!apply(&instance, Some(size())).unwrap());
        assert_eq!(
            fs::read_dir(instance.join(".update-backups"))
                .unwrap()
                .count(),
            1
        );
        // 修改设定会更新本实例；下一次不沿用其他实例已经准备过的完整尺寸。
        assert!(
            apply(
                &instance,
                Some(LaunchSize {
                    width: 960,
                    height: 540
                })
            )
            .unwrap()
        );
        assert_eq!(fs::read_to_string(root.join("neox.xml")).unwrap(), FIXTURE);
    }
    let missing = root.join("missing");
    fs::create_dir(&missing).unwrap();
    assert!(!apply(&missing, Some(size())).unwrap());
    fs::write(missing.join("neox.xml"), b"unsupported").unwrap();
    assert!(!apply(&missing, Some(size())).unwrap());
    assert_eq!(fs::read(missing.join("neox.xml")).unwrap(), b"unsupported");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn validates_external_dimensions_before_preparation() {
    assert!(
        LaunchSize {
            width: 0,
            height: 720
        }
        .validate()
        .is_err()
    );
    assert!(
        LaunchSize {
            width: 1280,
            height: 9000
        }
        .validate()
        .is_err()
    );
    assert!(size().validate().is_ok());
    assert!(
        serde_json::from_str::<LaunchSize>(r#"{"width":1280,"height":720,"path":"outside"}"#)
            .is_err()
    );
}

#[test]
fn reapplies_target_after_a_real_public_template_refresh() {
    // root 和 instance 都是本测试新建的临时目录，模拟官方更新，不访问安装目录。
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!("launch-template-{}-{stamp}", std::process::id()));
    let instance = root.join("instance");
    fs::create_dir_all(root.join("Documents")).unwrap();
    fs::create_dir_all(instance.join("Documents")).unwrap();
    fs::write(root.join("neox.xml"), FIXTURE).unwrap();
    fs::write(instance.join("neox.xml"), FIXTURE).unwrap();
    assert!(apply(&instance, Some(size())).unwrap());
    // updated 保留新的公共渲染字段；future 仅推进夹具文件时间，明确触发既有同步条件。
    let updated = FIXTURE.replace("Value='keep'", "Value='new-version'");
    fs::write(root.join("neox.xml"), &updated).unwrap();
    let future = SystemTime::now() + std::time::Duration::from_secs(2);
    fs::File::options()
        .write(true)
        .open(root.join("neox.xml"))
        .unwrap()
        .set_times(fs::FileTimes::new().set_modified(future))
        .unwrap();
    crate::multi_update_cache::sync(&root, &instance).unwrap();
    assert!(apply(&instance, Some(size())).unwrap());
    assert_eq!(
        fs::read_to_string(instance.join("neox.xml")).unwrap(),
        xml::rewrite(&updated, size()).unwrap()
    );
    assert_eq!(fs::read_to_string(root.join("neox.xml")).unwrap(), updated);
    assert_eq!(root.parent(), Some(std::env::temp_dir().as_path()));
    fs::remove_dir_all(root).unwrap();
}
