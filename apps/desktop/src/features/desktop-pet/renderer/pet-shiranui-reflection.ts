/** @file 将不知火当前骨骼姿势映到水面，反射复用游戏原版网格和贴图。 */
import {
  DetachedBindMode,
  Group,
  Matrix4,
  MeshBasicMaterial,
  SkinnedMesh,
  type Object3D,
} from 'three';

/** 水面略低于待机时的脚底，倒影由台面向下收敛。 */
const waterline = 0.12;
/** 固定取景将纵深压到脚底留白内，避免倒影在画布下沿硬切。 */
const reflectionCompression = 0.52;
const reflectionDepth = 3.45;
const reflectionOpacity = 0.62;

/**
 * 共享主体骨架，用负的纵向变换绘制同一帧的倒影。
 * @param model 当前不知火模型。
 * @returns 独立倒影节点、逐帧同步及释放方法。
 */
export function createShiranuiReflection(model: Object3D) {
  /** group 只包含反射网格；plane 将模型的世界坐标镜像到水面下。 */
  const group = new Group();
  const plane = new Matrix4()
    .makeScale(1, -reflectionCompression, 1)
    .setPosition(0, (1 + reflectionCompression) * waterline, 0);
  /** pairs 同步源网格显隐与世界变换；materials 只销毁倒影自己的材质。 */
  const pairs: { source: SkinnedMesh; reflected: SkinnedMesh }[] = [];
  const materials = new Map<MeshBasicMaterial, MeshBasicMaterial>();
  /** fade 在原版贴图裁切后应用，淡入淡出时倒影轮廓不会跳变。 */
  const fade = { value: 0 };
  model.traverse((source) => {
    if (!(source instanceof SkinnedMesh) || !(source.material instanceof MeshBasicMaterial)) return;
    /** original 使用主模型的裁切贴图，保留衣摆和扇羽的透明边缘。 */
    const original = source.material;
    if (!materials.has(original)) {
      /** material 将原蒙皮世界高度传给片元着色器，衰减水下倒影。 */
      const material = original.clone();
      material.transparent = true;
      material.depthWrite = false;
      material.premultipliedAlpha = false;
      material.alphaToCoverage = false;
      material.onBeforeCompile = (shader) => {
        shader.uniforms.reflectionFade = fade;
        shader.vertexShader = `varying float reflectedY;\n${shader.vertexShader}`.replace(
          '#include <project_vertex>',
          'reflectedY = (modelMatrix * vec4(transformed, 1.0)).y;\n#include <project_vertex>',
        );
        shader.fragmentShader =
          `uniform float reflectionFade;\nvarying float reflectedY;\n${shader.fragmentShader}`.replace(
            '#include <opaque_fragment>',
            `if (reflectedY > ${waterline.toFixed(2)}) discard;
          diffuseColor.a *= reflectionFade * smoothstep(${(waterline - reflectionDepth).toFixed(2)}, ${waterline.toFixed(2)}, reflectedY);
          #include <opaque_fragment>`,
          );
      };
      materials.set(original, material);
    }
    /** reflected 共享游戏骨骼和网格，绑定逆矩阵沿用主体，镜像只作用于最终位置。 */
    const reflected = new SkinnedMesh(source.geometry, materials.get(original)!);
    reflected.bindMode = DetachedBindMode;
    reflected.bind(source.skeleton, source.bindMatrix);
    reflected.matrixAutoUpdate = false;
    reflected.frustumCulled = false;
    reflected.renderOrder = 1;
    reflected.name = 'shiranuiWaterReflection';
    group.add(reflected);
    pairs.push({ source, reflected });
  });
  return {
    group,
    /** @param opacity 当前倒影的混合权重。@returns 无返回值。 */
    update(opacity: number): void {
      fade.value = opacity * reflectionOpacity;
      for (const { source, reflected } of pairs) {
        reflected.visible = source.visible;
        /** 将源的蒙皮结果映入独立网格，抵消 DetachedBindMode 自己应用的逆绑定矩阵。 */
        reflected.matrix
          .multiplyMatrices(plane, source.matrixWorld)
          .multiply(source.bindMatrixInverse)
          .multiply(reflected.bindMatrix);
        reflected.matrixWorldNeedsUpdate = true;
      }
    },
    /** 释放派生材质，原版几何、贴图、骨骼由主体释放。@returns 无返回值。 */
    dispose(): void {
      materials.forEach((material) => material.dispose());
      group.clear();
    },
  };
}
