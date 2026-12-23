/** @file 舞台星火粒子、不知火水月孔明灯及晴明庭院挂件/御灵光环的三维场景合成器。 */
import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  Points,
  PointsMaterial,
  RingGeometry,
  ShadowMaterial,
  SphereGeometry,
  type Scene,
} from "three";
import { disposeThreeSubtree } from "./dispose-three.ts";

/** 舞台动态附加特效控制器接口。 */
export interface StageSceneDecorController {
  readonly group: Group;
  /** 热切换画质档位时同步脚下接触柔影接收面的显隐状态。 */
  setContactShadow: (enabled: boolean) => void;
  update: (params: {
    readonly dt: number;
    readonly activeAction: string;
    readonly backdropOpacity: number;
    readonly totemVisible: boolean;
    readonly particlesEnabled: boolean;
  }) => void;
  dispose: () => void;
}

/**
 * 在主场景中挂载星火粒子、脚下法阵圆环、式神水月孔明灯与阴阳师庭院挂件/御灵伴随体。
 * @param scene Three.js 主场景。
 * @param modelSpan 角色高度尺度基准。
 * @param options 画质档位关联的粒子数与接触柔影开关。
 * @returns 可逐帧更新并支持完整显存释放的特效控制器。
 */
export function createStageSceneDecor(
  scene: Scene,
  modelSpan = 10,
  options?: {
    readonly particleCount?: number;
    readonly contactShadow?: boolean;
  },
): StageSceneDecorController {
  const s = Math.max(4, modelSpan) / 10;
  const group = new Group();
  group.name = "zaiji-stage-decor";
  scene.add(group);

  const shadowCatcher = new Mesh(
    new CircleGeometry(4.8 * s, 48),
    new ShadowMaterial({ opacity: 0.24 }),
  );
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.position.y = 0.01;
  shadowCatcher.receiveShadow = true;
  shadowCatcher.visible = Boolean(options?.contactShadow);
  group.add(shadowCatcher);

  const floorRing = new Mesh(
    new RingGeometry(3.2 * s, 3.55 * s, 48),
    new MeshBasicMaterial({
      color: new Color(0xdfb455),
      transparent: true,
      opacity: 0.34,
      side: DoubleSide,
    }),
  );
  floorRing.rotation.x = -Math.PI / 2;
  floorRing.position.y = 0.02;
  group.add(floorRing);

  const count = Math.max(12, options?.particleCount ?? 48);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const rad = (2.4 + (i % 5) * 0.9) * s;
    positions[i * 3] = Math.cos(angle) * rad;
    positions[i * 3 + 1] = (0.8 + (i % 7) * 1.25) * s;
    positions[i * 3 + 2] = Math.sin(angle) * rad;
  }
  const pGeo = new BufferGeometry();
  pGeo.setAttribute("position", new BufferAttribute(positions, 3));
  const pMat = new PointsMaterial({
    color: new Color(0xffcf78),
    size: 0.22 * s,
    transparent: true,
    opacity: 0.82,
  });
  const fireflies = new Points(pGeo, pMat);
  group.add(fireflies);

  const shiranuiGroup = new Group();
  const moonMat = new MeshBasicMaterial({
    color: new Color(0xffccd8),
    transparent: true,
    opacity: 0,
    side: DoubleSide,
  });
  const moonPlane = new Mesh(new CircleGeometry(5.8 * s, 40), moonMat);
  moonPlane.rotation.x = -Math.PI / 2 + 0.14;
  moonPlane.position.set(0, 0.05, -1.2 * s);
  shiranuiGroup.add(moonPlane);

  const lanternMat = new MeshBasicMaterial({
    color: new Color(0xffb85c),
    transparent: true,
    opacity: 0,
  });
  const lanternGeo = new CylinderGeometry(0.32 * s, 0.24 * s, 0.68 * s, 10);
  const lanterns = [-3.2, -1.4, 1.5, 3.4].map((xOff, idx) => {
    const mesh = new Mesh(lanternGeo, lanternMat);
    mesh.position.set(xOff * s, (3.2 + idx * 1.4) * s, (-2.2 - (idx % 2)) * s);
    shiranuiGroup.add(mesh);
    return mesh;
  });
  group.add(shiranuiGroup);

  const seimeiDesk = new Mesh(
    new CylinderGeometry(1.1 * s, 1.1 * s, 0.28 * s, 6),
    new MeshStandardMaterial({ color: new Color(0x6e4427) }),
  );
  seimeiDesk.position.set(1.8 * s, 0.16 * s, 1.1 * s);
  seimeiDesk.visible = false;
  group.add(seimeiDesk);

  const seimeiPetOrb = new Mesh(
    new SphereGeometry(0.52 * s, 16, 16),
    new MeshStandardMaterial({ color: new Color(0xe68b2e) }),
  );
  seimeiPetOrb.position.set(-1.5 * s, 0.55 * s, 1.2 * s);
  seimeiPetOrb.visible = false;
  group.add(seimeiPetOrb);

  const totemCrystal = new Mesh(
    new OctahedronGeometry(0.85 * s, 0),
    new MeshStandardMaterial({
      color: new Color(0x5ec8f8),
      emissive: new Color(0x1f5f8b),
    }),
  );
  totemCrystal.position.set(-2.6 * s, 5.4 * s, -1.6 * s);
  totemCrystal.visible = false;
  group.add(totemCrystal);

  let elapsed = 0;

  return {
    group,
    setContactShadow(enabled: boolean) {
      shadowCatcher.visible = enabled;
    },
    update({
      dt,
      activeAction,
      backdropOpacity,
      totemVisible,
      particlesEnabled,
    }) {
      elapsed += dt;
      fireflies.visible = particlesEnabled;
      if (particlesEnabled) fireflies.rotation.y += dt * 0.28;

      shiranuiGroup.visible = backdropOpacity > 0.005;
      moonMat.opacity = backdropOpacity * 0.42;
      lanternMat.opacity = backdropOpacity * 0.88;
      lanterns.forEach((l, idx) => {
        l.position.y = (((3 + idx * 1.6 + elapsed * 0.7) % 8.5) + 1.5) * s;
      });

      seimeiDesk.visible = activeAction === "yard_idle_0";
      seimeiPetOrb.visible =
        activeAction === "fumo" || activeAction === "doumao";
      totemCrystal.visible = totemVisible;
      if (totemVisible) {
        totemCrystal.rotation.y += dt * 1.1;
        totemCrystal.position.y = (5.3 + Math.sin(elapsed * 2.2) * 0.35) * s;
      }
    },
    dispose() {
      scene.remove(group);
      disposeThreeSubtree(group);
      pGeo.dispose();
      pMat.dispose();
    },
  };
}
