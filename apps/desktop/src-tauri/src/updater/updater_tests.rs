//! 增量更新加密验签与 ZJDELTA1 二进制差分还原单元测试。

use super::{
    delta::{DELTA_MAGIC, apply_zaiji_delta},
    manifest::{ENVELOPE_FORMAT, UpdateEnvelope},
    verify::{PublicKeyStatus, parse_public_key_text, verify_envelope_with_key},
};
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64_STANDARD};
use ed25519_dalek::{Signer as _, SigningKey};
use flate2::{Compression, write::ZlibEncoder};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

pub(super) fn unique_temp_dir(label: &str) -> PathBuf {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("zaiji-updater-{label}-{stamp}"));
    fs::create_dir_all(&dir).unwrap();
    dir
}

pub(super) fn write_sample_delta(path: &Path, target_len: u64, ops: &[u8]) {
    let mut out = Vec::new();
    out.extend_from_slice(DELTA_MAGIC);
    out.extend_from_slice(&target_len.to_le_bytes());
    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
    encoder.write_all(ops).unwrap();
    out.extend_from_slice(&encoder.finish().unwrap());
    fs::write(path, out).unwrap();
}

#[test]
fn ed25519_envelope_accepts_valid_signature_and_rejects_tampering() {
    let signing_key = SigningKey::from_bytes(&[7_u8; 32]);
    let pubkey_bytes = signing_key.verifying_key().to_bytes();
    let pubkey_b64 = BASE64_STANDARD.encode(pubkey_bytes);
    assert_eq!(
        parse_public_key_text(&format!("# comment\n{pubkey_b64}\n")),
        PublicKeyStatus::Configured(pubkey_bytes)
    );
    assert_eq!(
        parse_public_key_text("# only comments\n\n"),
        PublicKeyStatus::Unconfigured
    );

    let sha = "a".repeat(64);
    let payload = serde_json::json!({
        "schemaVersion": 1,
        "version": "0.1.1",
        "publishedAt": "2026-12-23T12:00:00Z",
        "notes": "修复多开与增量更新",
        "releaseTag": "v0.1.1",
        "fullInstaller": { "assetFile": "zaiji-0.1.1-x64-setup.exe", "sizeBytes": 120000000, "sha256": sha },
        "deltas": []
    })
    .to_string();
    let signature = signing_key.sign(payload.as_bytes());
    let envelope = UpdateEnvelope {
        format: ENVELOPE_FORMAT.into(),
        payload: payload.clone(),
        signature: BASE64_STANDARD.encode(signature.to_bytes()),
    };
    let raw = serde_json::to_string(&envelope).unwrap();
    let parsed = verify_envelope_with_key(&raw, &pubkey_bytes).unwrap();
    assert_eq!(parsed.version, "0.1.1");

    let tampered = UpdateEnvelope {
        payload: payload.replace("0.1.1", "0.1.2"),
        ..envelope
    };
    assert!(
        verify_envelope_with_key(&serde_json::to_string(&tampered).unwrap(), &pubkey_bytes)
            .is_err()
    );
    assert!(verify_envelope_with_key(&raw, &[9_u8; 32]).is_err());
}

#[test]
fn zjdelta1_applies_copy_and_insert_and_rejects_corrupt_bounds() {
    let dir = unique_temp_dir("delta");
    let base_path = dir.join("base.bin");
    let patch_path = dir.join("delta.zjp");
    let out_path = dir.join("out.bin");
    fs::write(&base_path, b"HEADER-0123456789-UNCHANGED-PAYLOAD").unwrap();

    let mut ops = Vec::new();
    ops.push(0x02);
    ops.extend_from_slice(&4_u32.to_le_bytes());
    ops.extend_from_slice(b"NEW-");
    ops.push(0x01);
    ops.extend_from_slice(&7_u64.to_le_bytes());
    ops.extend_from_slice(&28_u32.to_le_bytes());
    ops.push(0x00);
    write_sample_delta(&patch_path, 32, &ops);

    assert_eq!(
        apply_zaiji_delta(&base_path, &patch_path, &out_path).unwrap(),
        32
    );
    assert_eq!(
        fs::read(&out_path).unwrap(),
        b"NEW-0123456789-UNCHANGED-PAYLOAD"
    );

    let bad_patch = dir.join("bad.zjp");
    let mut bad_ops = vec![0x01];
    bad_ops.extend_from_slice(&999_u64.to_le_bytes());
    bad_ops.extend_from_slice(&4_u32.to_le_bytes());
    bad_ops.push(0x00);
    write_sample_delta(&bad_patch, 4, &bad_ops);
    assert!(apply_zaiji_delta(&base_path, &bad_patch, &out_path).is_err());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn manifest_and_pet_catalog_enforce_domain_kind_separation() {
    use super::manifest_validate::parse_and_validate_manifest;
    use crate::pet_catalog_fetch::verify::{
        PET_CATALOG_ENVELOPE_FORMAT, VerifiedPetCatalogState, verify_and_cache_pet_catalog,
    };

    let sha = "b".repeat(64);
    let valid_update = serde_json::json!({
        "kind": "zaiji-app-update",
        "schemaVersion": 1,
        "version": "0.1.2",
        "publishedAt": "2026-12-27T00:00:00Z",
        "notes": "ok",
        "releaseTag": "v0.1.2",
        "fullInstaller": { "assetFile": "zaiji-0.1.2-x64-setup.exe", "sizeBytes": 1024, "sha256": sha },
        "deltas": []
    })
    .to_string();
    assert!(parse_and_validate_manifest(&valid_update).is_ok());

    let wrong_update = valid_update.replace("zaiji-app-update", "zaiji-pet-catalog");
    assert!(parse_and_validate_manifest(&wrong_update).is_err());

    let signing_key = SigningKey::from_bytes(&[11_u8; 32]);
    let pubkey_bytes = signing_key.verifying_key().to_bytes();
    let sign_pet = |kind: &str| {
        let payload = serde_json::json!({
            "kind": kind,
            "version": 1,
            "models": [{ "id": "shiranui", "version": "1.0.0", "assetFile": "shiranui.zip", "sha256": sha, "sizeBytes": 2048 }]
        })
        .to_string();
        let sig = signing_key.sign(payload.as_bytes());
        serde_json::json!({
            "format": PET_CATALOG_ENVELOPE_FORMAT,
            "payload": payload,
            "signature": BASE64_STANDARD.encode(sig.to_bytes())
        })
        .to_string()
    };
    let state = VerifiedPetCatalogState::default();
    assert!(
        verify_and_cache_pet_catalog(&sign_pet("zaiji-pet-catalog"), &pubkey_bytes, &state).is_ok()
    );
    assert!(
        verify_and_cache_pet_catalog(&sign_pet("zaiji-app-update"), &pubkey_bytes, &state).is_err()
    );
}
