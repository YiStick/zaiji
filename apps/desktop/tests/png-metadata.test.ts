/** @file 验证 PNG 优化仅移除 XMP，保留像素、颜色、透明度、动画及异常输入。 */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'vitest';
import { stripPngXmp } from '../tools/png-metadata';
import { pngChunk, pngFixture, xmpFixture } from './png-metadata-fixtures';

/** 非编辑元数据和全部像素块都必须逐字节保留，优化应可重复执行。 */
test('只移除 Adobe XMP，保留颜色、透明度和版权文本', () => {
  /** retained 包含伽马、ICC 配置和非 XMP 国际文本，不应被优化移除。 */
  const retained = [
    pngChunk('gAMA', Buffer.from('0000b18f', 'hex')),
    pngChunk('iCCP', Buffer.from('color-profile')),
    pngChunk('tRNS', Buffer.from([0, 128])),
    pngChunk('iTXt', Buffer.from('Copyright\0\0\0\0\0作者来源')),
    pngChunk('tEXt', Buffer.from('Software\0来源工具')),
  ];
  /** original 含两个 XMP；expected 包含完整的原始非 XMP 字节。 */
  const original = pngFixture([xmpFixture(), ...retained, xmpFixture()]);
  const expected = pngFixture(retained);
  const optimized = stripPngXmp(original);
  assert.deepEqual(optimized, expected);
  assert.deepEqual(stripPngXmp(optimized), expected);
  assert.deepEqual(original, pngFixture([xmpFixture(), ...retained, xmpFixture()]));
});

/** 不重新编码动画，不删除图片结束标记后的未知附加内容。 */
test('保留动画控制块、帧数据及原始尾部', () => {
  /** animation 为动画相关字节；trailing 是应完整保留的附加内容。 */
  const animation = [
    pngChunk('acTL', Buffer.alloc(8)),
    pngChunk('fcTL', Buffer.alloc(26)),
    pngChunk('fdAT', Buffer.from([0, 0, 0, 1, 2, 3])),
  ];
  const trailing = Buffer.from('附加数据');
  assert.deepEqual(
    stripPngXmp(Buffer.concat([pngFixture([xmpFixture(), ...animation]), trailing])),
    Buffer.concat([pngFixture(animation), trailing]),
  );
});

/** 异常文件原样透传，避免优化引入新的图片损坏。 */
test('非 PNG、截断数据、异常长度及错误 CRC 均不修改', () => {
  /** valid 为有 XMP 的完整图片；corrupt 与 oversized 分别模拟校验和长度异常。 */
  const valid = pngFixture([xmpFixture()]);
  const corrupt = Buffer.from(valid);
  const oversized = Buffer.from(valid);
  corrupt[corrupt.length - 1] ^= 1;
  oversized.writeUInt32BE(0xffffffff, 33);
  for (const input of [
    Buffer.from('JPEG'),
    valid.subarray(0, 15),
    valid.subarray(0, -1),
    corrupt,
    oversized,
  ]) {
    assert.equal(stripPngXmp(input), input);
  }
});

/** 关键字相似不代表可删除，普通图片也不应被重新编码。 */
test('无 XMP 或只有相似关键字时返回原始内容', () => {
  /** original 包含其他工具的文本关键字，应保留原样。 */
  const original = pngFixture([
    pngChunk('iTXt', Buffer.from('XML:com.adobe.xmp.other\0\0\0\0\0数据')),
  ]);
  assert.equal(stripPngXmp(original), original);
  assert.equal(stripPngXmp(pngFixture()).length, pngFixture().length);
});
