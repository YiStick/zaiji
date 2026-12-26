/** @file 验证紧凑视图保持模型尺寸，台词随站立与坐姿变化且不越出窗口。 */
import { Group, Object3D, OrthographicCamera, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createPetSpeechAnchor,
  fitPetCamera,
} from '../src/features/desktop-pet/renderer/pet-layout';

afterEach(() => document.body.replaceChildren());

describe('桌宠高度和台词布局', () => {
  it('缩短窗口时保持横向模型比例和脚底留白，避免人物跟着缩小', () => {
    /** camera 为真实正交相机；point 测量同一世界坐标的画面横向位置。 */
    const camera = new OrthographicCamera();
    const point = new Vector3(10, 0, 0);
    fitPetCamera(camera, 364, 401);
    camera.updateMatrixWorld(true);
    const wide = point.clone().project(camera).x;
    fitPetCamera(camera, 364, 323);
    camera.updateMatrixWorld(true);
    expect(point.clone().project(camera).x).toBeCloseTo(wide, 6);
    expect(camera.position.y + camera.bottom).toBeCloseTo(-1.5, 6);
  });

  it('横向预留展扇空间后，人物的像素比例与纵向位置保持相同', () => {
    /** camera、point 使用真实投影，对比原画布与加宽画布的屏幕像素。 */
    const camera = new OrthographicCamera();
    const point = new Vector3(8, 19, 0);
    fitPetCamera(camera, 364, 323);
    camera.updateMatrixWorld(true);
    const before = point.clone().project(camera);
    fitPetCamera(camera, 528, 323);
    camera.updateMatrixWorld(true);
    const after = point.clone().project(camera);
    expect((after.x * 528) / 2).toBeCloseTo((before.x * 364) / 2, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
    expect(camera.right).toBeGreaterThan(28);
  });

  it('坐下时气泡跟随头部下移，水平移动时仍保持在窗口内', () => {
    /** root、character 和 canvas 对应实际桌宠的三级 DOM 结构。 */
    const root = document.createElement('aside');
    root.className = 'desktop-pet';
    const character = document.createElement('button');
    const canvas = document.createElement('canvas');
    root.append(character);
    character.append(canvas);
    document.body.append(root);
    Object.defineProperties(root, { clientWidth: { value: 380 }, clientHeight: { value: 340 } });
    Object.defineProperties(character, { offsetLeft: { value: 8 }, offsetTop: { value: 0 } });
    Object.defineProperties(canvas, { clientWidth: { value: 364 }, clientHeight: { value: 323 } });
    /** model、head 和 camera 使用真实世界矩阵与投影，不模拟定位结果。 */
    const model = new Group();
    const head = new Object3D();
    head.name = 'bip01_head';
    model.add(head);
    const camera = new OrthographicCamera();
    fitPetCamera(camera, 364, 323);
    camera.updateMatrixWorld(true);
    const anchor = createPetSpeechAnchor(canvas, model, camera);
    head.position.set(0, 19, 0);
    anchor.update();
    const standing = Number.parseFloat(root.style.getPropertyValue('--pet-speech-y'));
    head.position.set(0, 9, 0);
    anchor.update();
    const sitting = Number.parseFloat(root.style.getPropertyValue('--pet-speech-y'));
    expect(sitting - standing).toBeGreaterThan(85);
    expect(sitting - standing).toBeLessThan(95);
    head.position.x = 100;
    anchor.update();
    expect(root.style.getPropertyValue('--pet-speech-x')).toBe('232.0px');
    head.position.y = 100;
    anchor.update();
    expect(root.style.getPropertyValue('--pet-speech-y')).toBe('70.0px');
    anchor.dispose();
  });
});
