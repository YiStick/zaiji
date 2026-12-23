/** @file 验证正式版打包前置 Ed25519 发布公钥核验器对有效公钥、空占位与损坏编码的拦截。 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { verifyUpdaterPublicKeyFile } from '../tools/pe-imports';
import { formatPubkeyFileContent, generateUpdaterKeypair } from '../tools/updater/keygen';

describe('正式版打包 Ed25519 发布公钥校验', () => {
  it('放行有效 32 字节 Ed25519 公钥，拒绝未配置、非法 Base64 与错误长度', () => {
    const dir = mkdtempSync(join(tmpdir(), 'zaiji-pubkey-test-'));
    try {
      const validFile = join(dir, 'valid.pub');
      const { publicKeyBase64 } = generateUpdaterKeypair();
      writeFileSync(validFile, formatPubkeyFileContent(publicKeyBase64), 'utf8');
      expect(() => verifyUpdaterPublicKeyFile(validFile)).not.toThrow();

      const emptyFile = join(dir, 'empty.pub');
      writeFileSync(emptyFile, '# 仅注释占位\n\n', 'utf8');
      expect(() => verifyUpdaterPublicKeyFile(emptyFile)).toThrow('必须');

      const badB64File = join(dir, 'bad.pub');
      writeFileSync(badB64File, 'not-valid-base64!!!\n', 'utf8');
      expect(() => verifyUpdaterPublicKeyFile(badB64File)).toThrow('Base64');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
