# 雪夜小镇的写实渲染调研

2026-12-15 · 以仓库提交 `aba4035` 和本地安装的 [Three.js 0.187.0](../../pnpm-lock.yaml) 为基线。以下是代码核查、实景尺度推算和实施建议，未把主观观感换算成倍数。文档中的基线代码链接指向原提交，便于改版后复查。

## 先解决什么

从[原版广场预览](https://github.com/Acrelate/ChristmasWonderland/blob/aba4035cff7e218d6c58a63ba70e2f089a1e538c/public/previews/snowy-christmas-eve.png)看，首要问题是俯视构图把人、屋和树压成模型，树下礼盒缺少接触阴影，大片石道有砖缝但反光一致，远山显出三角面。建议先在不开辉光的视图里处理尺度、轮廓、光影和材料，最后调整发光强度。用同一机位平移几步，核对前后遮挡、反光移动和枝叶厚度。

### 1. 让相机落到街上

**核查**　[旧开场](https://github.com/Acrelate/ChristmasWonderland/blob/aba4035cff7e218d6c58a63ba70e2f089a1e538c/src/scenes/snowy-christmas-eve/scene.ts)第 7 秒已到 4 米高，最后却退回 [9 米高的广场视点](https://github.com/Acrelate/ChristmasWonderland/blob/aba4035cff7e218d6c58a63ba70e2f089a1e538c/src/scenes/snowy-christmas-eve/interactions.ts)。[步行眼高](../../src/scenes/snowy-christmas-eve/navigation.ts)为 1.68 米。Three.js 的 [PerspectiveCamera.fov](https://threejs.org/docs/pages/PerspectiveCamera.html) 是垂直视角，改动后要更新投影矩阵。

**建议**　让开场、跳过、回到广场共用一个贴近步行高度的落点，全景保留俯瞰机位。按树高约 12.1 米、眼高 1.7 米、水平距离 18 米估算，树根到星顶张角约 35.4°。可从 43° 纵向视角和约 5.6 米高的目标点开始试拍。横屏留出灯柱近景，竖屏另核对树宽和界面占位。检查镜头推进时有无人脸、广告牌或灯串穿镜。

### 2. 月光、环境和接触阴影

**核查**　[旧天幕](https://github.com/Acrelate/ChristmasWonderland/blob/aba4035cff7e218d6c58a63ba70e2f089a1e538c/src/scenes/snowy-christmas-eve/fx.ts)把月亮置于 `(-0.42, 0.255, -1)` 方向，[主光](https://github.com/Acrelate/ChristmasWonderland/blob/aba4035cff7e218d6c58a63ba70e2f089a1e538c/src/scenes/snowy-christmas-eve/scene.ts)从 `(-32, 51, -24)` 照向原点。根据 [DirectionalLight 的方向定义](https://threejs.org/docs/pages/DirectionalLight.html)，两者归一化后取点积再求反余弦，偏差约 45.7°。旧月盘用两条单位射线间距 0.024–0.025 作半径，直径约 2.8°。按 [NASA 给出的月球半径 1,740 公里和平均距离 384,400 公里](https://science.nasa.gov/moon/facts/)，平均角直径约为 `2 × asin(1740 / 384400) ≈ 0.52°`。

**建议**　天空与定向光共用一个方向。月盘边缘从射线间距约 0.0045 起调，散射晕单独控制。降低仰角后检查远端投影覆盖和墙面自阴影。固定结构继续缓存月光阴影，改变投影物或光源方向时置 `shadow.needsUpdate`。轻微调整 `normalBias` 后重点看柱脚是否脱离地面。[LightShadow 参数及更新规则](https://threejs.org/docs/pages/LightShadow.html)

**核查**　[标准节点材质](https://threejs.org/docs/pages/MeshStandardNodeMaterial.html)会读取 [Scene.environment](https://threejs.org/docs/pages/Scene.html)。r187 对环境贴图按粗糙度预滤波，立方体每面至少 256 像素，同一渲染器按源纹理缓存，释放源纹理会触发相应缓存目标的清理。[PMREMGenerator 实现](https://github.com/mrdoob/three.js/blob/r187/src/renderers/common/extras/PMREMGenerator.js) · [PMREMNode 缓存](https://github.com/mrdoob/three.js/blob/r187/src/nodes/pmrem/PMREMNode.js)

**建议**　给金属彩球、铜件、潮湿石面提供冷色天空、暗林及暖窗的反射环境。优先试一次生成的静态环境贴图，降低半球光以防阴影发灰。小于 1024 × 512 的输入未必能继续缩小预滤波目标。记录首帧耗时，检查室内是否混入室外冷光。对仅挂在场景或节点内部的纹理，在 `bag.onDispose` 显式释放，现有[资源遍历](../../src/engine/three/dispose.ts)只查材质直接持有的纹理。

**建议**　用树根、礼盒、灯座和墙根的实际坐标预计算柔和的地面遮蔽，保留行人随脚移动的短阴影。若使用 `aoNode`，1 表示不衰减，它影响间接光，在强直射灯下要另核对接触处明暗。可把静态窗光和遮蔽放进同一张纹理的不同通道。[AONode 计算](https://github.com/mrdoob/three.js/blob/r187/src/nodes/lighting/AONode.js) · [PhysicalLightingModel 间接光](https://github.com/mrdoob/three.js/blob/r187/src/nodes/functions/PhysicalLightingModel.js)

### 3. 让积雪、石缝和树枝经得起近看

**核查**　[旧几何](https://github.com/Acrelate/ChristmasWonderland/blob/aba4035cff7e218d6c58a63ba70e2f089a1e538c/src/scenes/snowy-christmas-eve/geometry.ts)在镇内大部将地形高度设为零，雪与砖共用 0.92 的粗糙度。主树有七层锥形树冠和 3,600 个五棱锥枝梢。山体先转为无索引几何再算顶点法线，[Three.js 对此会返回各自的面法线](https://threejs.org/docs/pages/BufferGeometry.html)。

**建议**　将雪、压实雪、裸露湿石和砖缝的遮罩同时驱动底色、粗糙度和法线。让湿石在斜视角出现断续反光，积雪边缘靠实体雪垄产生轮廓。颜色贴图按 sRGB 标注，高度、粗糙度、法线保留无色彩空间。TSL 的 `bumpMap` 会在纹理坐标上求差分，纯世界坐标噪声应显式求斜率或预生成高度纹理。[材质通道定义](https://threejs.org/docs/pages/MeshStandardMaterial.html) · [BumpMapNode 采样实现](https://github.com/mrdoob/three.js/blob/r187/src/nodes/display/BumpMapNode.js)

**建议**　主树从树干向外分枝，让重枝下垂、枝端略翘，外缘穿插不同朝向的针叶片，积雪集中在向上的枝面。重复枝叶按材质实例化，优先用 `alphaTest` 裁去透明处。开启多重采样时可对比 `alphaToCoverage` 的边缘质量。山体保留索引后重算法线，按坡度和海拔混合岩石、积雪，再按距离降低反差。[InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) · [Material 透明裁切](https://threejs.org/docs/pages/Material.html)

### 4. 保留两种后端，按成本分级

**核查**　[WebGPURenderer](https://threejs.org/docs/pages/WebGPURenderer.html)支持 WebGL 2 回退及 `forceWebGL`。旧工程已按后端区分后处理。平面反射的 `resolutionScale=0.5` 将宽高分别减半，但仍有虚拟相机的额外场景绘制。[ReflectorNode 源码](https://github.com/mrdoob/three.js/blob/r187/src/nodes/utils/ReflectorNode.js) · [BloomNode 阈值和强度](https://threejs.org/docs/pages/BloomNode.html)

**建议**　双后端共享主树、地形、材质和基础光照。在标准模式上调试反射与辉光，轻量模式用冰裂纹、视角相关反光和小范围光晕保留视觉线索。避免给每处湿地各开一次反射。调辉光时保持路灯框、灯丝、窗格和钟面指针可辨。

## 验收方法

1. 在相同画布和后端下，对照旧版与新版的开场、站立广场、木屋近景、冰面和林间雪径。各保留一次横向移动，检查反射、远近视差、枝梢闪烁和积雪穿插。复测灯光互动、礼盒、室内返回和减少动态效果。
2. 用[项目调试参数](../../README.md)分别测试 `?stats=1`、`?stats=1&webgl=1`、`?stats=1&lite=1`。记录 HUD 实际后端、画布尺寸、DPR、首帧、P50/P95 帧间隔、绘制调用和纹理占用。强制回退只能证明该后端在测试设备能运行。
3. 固定时间截图用于对照构图，帧率另在前台连续播放测量。历史[性能记录](phase-5-validation.md)存在约一秒的异常帧间隔，不能据此给出新版本的速度提升比例。若帧时间超预算，依次隔离冰面反射、辉光、像素比、透明枝叶覆盖和远景密度，按实测成本决定降级顺序。
