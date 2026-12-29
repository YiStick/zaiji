/** @file 核心 glTF 2.0 GLB 结构与优化统计类型定义（零扩展依赖）。 */

/** GLB v2 容器固定魔数与块类型标识。 */
export const GLB_MAGIC = 0x46546c67;
export const GLB_JSON_CHUNK = 0x4e4f534a;
export const GLB_BIN_CHUNK = 0x004e4942;

/** glTF 2.0 向量维度映射表。 */
export const TYPE_COMPONENTS: Readonly<Record<string, number>> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

/** glTF 2.0 组件字节宽度映射表。 */
export const COMPONENT_BYTES: Readonly<Record<number, number>> = {
  5120: 1,
  5121: 1,
  5122: 2,
  5123: 2,
  5125: 4,
  5126: 4,
};

/** glTF 缓冲视图描述。 */
export interface GltfBufferView {
  /** 所属缓冲编号。 */ buffer: number;
  /** 字节偏移。 */ byteOffset?: number;
  /** 视图字节长度。 */ byteLength: number;
  /** 顶点属性交错步长（仅 ARRAY_BUFFER 且为 4 的倍数）。 */ byteStride?: number;
  /** GPU 目标类型（34962 顶点 / 34963 索引）。 */ target?: number;
}

/** glTF Accessor 视图元数据。 */
export interface GltfAccessor {
  /** 引用的 BufferView 编号；缺省按规范零初始化。 */ bufferView?: number;
  /** 相对 BufferView 的字节偏移。 */ byteOffset?: number;
  /** 组件编码类型（5120..5126）。 */ componentType: number;
  /** 是否按规范归一化到浮点域。 */ normalized?: boolean;
  /** 元素个数。 */ count: number;
  /** 向量或矩阵类型名。 */ type: string;
  /** 各分量最小值（原始编码域）。 */ min?: number[];
  /** 各分量最大值（原始编码域）。 */ max?: number[];
  /** 稀疏覆盖块（当前工具显式阻断）。 */ sparse?: Record<string, unknown>;
}

/** glTF 网格图元。 */
export interface GltfPrimitive {
  /** 顶点属性名到 Accessor 编号映射。 */ attributes: Record<string, number>;
  /** 索引 Accessor 编号。 */ indices?: number;
  /** 材质编号。 */ material?: number;
  /** 图元绘制模式。 */ mode?: number;
  /** 变形目标列表。 */ targets?: Record<string, number>[];
}

/** glTF 网格定义。 */
export interface GltfMesh {
  /** 网格名。 */ name?: string;
  /** 图元列表。 */ primitives: GltfPrimitive[];
  /** 默认变形权重。 */ weights?: number[];
}

/** glTF 场景或骨骼节点。 */
export interface GltfNode {
  /** 节点名称。 */ name?: string;
  /** 局部平移。 */ translation?: number[];
  /** 局部四元数旋转。 */ rotation?: number[];
  /** 局部缩放。 */ scale?: number[];
  /** 局部 4×4 矩阵（存在时不按 TRS 裁静息）。 */ matrix?: number[];
  /** 子节点编号列表。 */ children?: number[];
  /** 绑定网格编号。 */ mesh?: number;
  /** 绑定蒙皮编号。 */ skin?: number;
}

/** glTF 蒙皮骨架定义。 */
export interface GltfSkin {
  /** 逆绑定矩阵 Accessor 编号。 */ inverseBindMatrices?: number;
  /** 骨架根节点编号。 */ skeleton?: number;
  /** 骨骼节点编号表。 */ joints: number[];
  /** 蒙皮名称。 */ name?: string;
}

/** glTF 动画采样器。 */
export interface GltfAnimSampler {
  /** 时间轴 Accessor 编号。 */ input: number;
  /** 插值模式（LINEAR / STEP / CUBICSPLINE）。 */ interpolation?: string;
  /** 输出值 Accessor 编号。 */ output: number;
  [key: string]: unknown;
}

/** glTF 动画通道。 */
export interface GltfAnimChannel {
  /** 关联采样器编号。 */ sampler: number;
  /** 目标节点与属性路径。 */ target: { node?: number; path: string };
  [key: string]: unknown;
}

/** glTF 动画片段。 */
export interface GltfAnimation {
  /** 片段名称。 */ name?: string;
  /** 通道列表。 */ channels: GltfAnimChannel[];
  /** 采样器列表。 */ samplers: GltfAnimSampler[];
  [key: string]: unknown;
}

/** glTF 图片引用（外置 URI 或内嵌 BufferView）。 */
export interface GltfImage {
  /** 外置相对路径。 */ uri?: string;
  /** MIME 类型。 */ mimeType?: string;
  /** 内嵌字节所属 BufferView 编号。 */ bufferView?: number;
  /** 图片名称。 */ name?: string;
}

/** glTF 2.0 JSON 根文档。 */
export interface GltfRoot {
  /** 资产版本与生成器元数据。 */ asset: { version: string; [key: string]: unknown };
  /** 缓冲声明。 */ buffers?: { byteLength: number; uri?: string }[];
  /** 缓冲视图表。 */ bufferViews?: GltfBufferView[];
  /** Accessor 表。 */ accessors?: GltfAccessor[];
  /** 网格表。 */ meshes?: GltfMesh[];
  /** 节点表。 */ nodes?: GltfNode[];
  /** 蒙皮表。 */ skins?: GltfSkin[];
  /** 动画表。 */ animations?: GltfAnimation[];
  /** 图片表。 */ images?: GltfImage[];
  /** 使用扩展列表。 */ extensionsUsed?: string[];
  /** 必需扩展列表。 */ extensionsRequired?: string[];
  [key: string]: unknown;
}

/** 动画瘦身统计。 */
export interface AnimOptimizeStats {
  /** 原始与保留动画通道数。 */ originalChannels: number;
  keptChannels: number;
  /** 剔除静息常量与折叠非静息常量通道数。 */ prunedRestChannels: number;
  collapsedConstantChannels: number;
  /** 原始与保留关键帧总数。 */ originalKeyframes: number;
  keptKeyframes: number;
}

/** GLB 总体瘦身统计。 */
export interface GlbOptimizeStats {
  /** 原始与优化后字节数。 */ beforeBytes: number;
  afterBytes: number;
  /** 优化前后 BufferView 与 Accessor 数量。 */ beforeBufferViews: number;
  afterBufferViews: number;
  beforeAccessors: number;
  afterAccessors: number;
  /** 动画瘦身统计。 */ animation: AnimOptimizeStats;
}
