# 雪夜小镇实机记录

2026-12-15，`realism` 分支。以 `130e60f` 为起点，资源库为 `7f6653e`，照明为 `58ebb9a`，街景和摄影效果为 `ea1ef24`。参见[调研](realism-research.md)和[初始方案](realism-plan.md)。

![广场](../../public/previews/realism.png)

[摊街漫游](../../public/previews/realism-market.png) · [林间雪径](../../public/previews/realism-trail.png) · [街面步行](../../public/previews/realism-walk.png)。四张图片均由标准 WebGPU 模式直接导出。

## 2026-12-15 阶段验收

在第一轮基础上，`a630ccc` 加入街景细节，`64e6439` 加入火光和天气效果。收尾版加入步态、音效和四张预览。

- **道具和建筑**　[清单](../../public/assets-manifest.json)中的 20 种模型均有场景位置。启动加载 5 种，另外 15 种按相机距离分批加载，每次最多同时加载两种。标准和轻量模式分别在 18 米和 10 米内触发。小道具可用时将贴图缩至 512 或 256 像素宽再上传，下载仍使用原文件。已加载的模型保留至退出场景。墙面、梁柱、屋瓦和树皮使用新贴图。窗玻璃叠加随视角变化的 HDR 环境反射，不能实时映出路人。
- **摄影与照明**　调整月光、曝光和阴影柔度。标准 WebGPU 添加低强度镜头光晕和颗粒。招牌、屋檐增加积雪、冰柱和木构件。
- **天气与火光**　近、中、远距离的雪花大小和透明度随视距变化。风场驱动飘雪，近处行人按各自的呼吸节奏生成白雾。四处火桶使用体积火焰、烟、余烬和动态灯光。轻量模式隐藏呼气。减少动态效果时停用步行起伏、呼气、风雪飘动与火光变化。
- **步行与声音**　步行速度为 2.2 米/秒，加速为 5.6 米/秒。键盘和触屏共用碰撞后的位移，镜头起伏最多 1.8 厘米，左右摆动最多 2.4 厘米。飞行和镜头跳转不触发脚步。声音默认关闭，开启后按区域模拟雪地或石路脚步，最近火桶的距离与方位控制音量和左右声道。室内减弱风声。
- **复验方法**　运行 `pnpm test` 和 `pnpm build`，再启动 `pnpm preview`。本轮 12 项自动化测试覆盖步态、光照、导航、资源完整性和下载失败后的恢复。未做音频波形或多设备听感测试。

### 合并前复查

- 进入摊街前，前进和后退均不可用。抵达第一站后前进，进入面包房再返回，应保留第二站。摊街站点与步行共用 1.68 米视高，在平地按住下降不改变步速。石路和雪地的声音按道路中心线和大致边界选择，过渡带没有逐像素采样着色器噪声。
- 暂停时声音同步挂起，截图与窗口缩放可重绘静止画面。已在 WebGPU 生产预览中打开检查导出的 PNG，并复查摊街、室内返回、轻量和减少动态效果。WebGL2 通过 `?webgl=1` 检查冰湖、静音和暂停恢复。
- 长椅、野餐桌、木箱、桶和树桩在扫描模型就绪前使用简化几何体。下载失败时保留简化版本。无碰撞的装饰物若加载失败，本次访问会略过。退出场景释放贴图位图。
- 日常构建直接使用已提交资源。需要重新获取时运行 `node tools/fetch-assets.mjs --models --textures`，也可仅选一组。工具校验来源、文件名、大小与 Poly Haven 提供的 MD5，逐个替换校验通过的文件。整批出现错误时返回非零退出码并保留旧清单，已成功写入的文件可供下次重用。

本机生产预览，1280 × 720，DPR 1。以下为面板单个采样窗口的帧提交数据。首帧时间从面板挂载开始，包含渲染器初始化。WebGL2 使用第二组火焰优化后的复测数据。

| 机位 | 首帧 | 帧率 | p50 / p95 | 绘制调用 | 渲染器内存 |
| --- | ---: | ---: | ---: | ---: | ---: |
| WebGPU 广场 | 2103 ms | 60.0 | 17 / 18 ms | 565 | 395.0 MiB |
| WebGPU 摊街 | 同一会话 | 60.0 | 17 / 18 ms | 356 | 425.9 MiB |
| WebGPU 雪径 | 同一会话 | 58.6 | 17 / 19 ms | 162 | 471.5 MiB |
| WebGL2 广场 | 2066 ms | 60.2 | 17 / 19 ms | 292 | 372.9 MiB |

切换画质、首次进入新区域时会出现短时掉帧。一次切换轻量画质的采样窗口为 13.7 fps。多区域漫游后内存会增加。未在手机和集成显卡上验证。人物和林木仍沿用程序化模型。

## 第一轮实现记录（ea1ef24）

- 全镇按 1 米间隔烘焙 116 × 26 × 132 个探针。两张 RGBA16F 纹理存储照度换算后的漫反射亮度、天空可见度、入射方向与方向置信度。计入地面反弹后实测 4,497 个发光采样点，64 个遮挡盒，单次烘焙约 170 毫秒。
- 入口两盏路灯在 WebGPU 下缓存立方体阴影，月光保留方向阴影。其他灯柱以实时点光源为地面和行人补光。地面使用独立的石材高度图，保留默认设备的采样器限额。用 `?nopoints=1` 和默认页面分别跳过开场，能看见广场两侧和人物受光的差别。
- 标准 WebGPU 沿视线到首个不透明表面最多采样 44 米，使用 12 次三维采样累积随高度衰减的雾。景深取决于相机到目标的距离，漫游时减弱，减少动态效果时取消模糊。室内不叠加户外雾。
- 所有模式加载 [Poly Haven](https://polyhaven.com/license) 的铸铁路灯、木长椅、木箱和酒桶，使用实例批次。资源加载失败时保留简化街景。其余模型仅列入[本地资源清单](../../public/assets-manifest.json)。木窗带有窗棂、进深、倒角和积雪，窗内通过图集视差表现。
- 轻量模式减少雪花、林木和广场灯光开销。轻量模式和 WebGL2 均跳过反射、屏幕空间环境光遮蔽、体积雾、景深和辉光。三种模式共享探针精度和四类模型。

## 第一轮本地验证

生产预览的广场落点，1280 × 720，DPR 1。下表为各模式一次稳定的 5 秒采样，来自 `?stats=1`。面板测量帧提交间隔，首帧时间从挂载面板开始。多个标签页曾同时加载，首帧时间不宜跨模式排名。

| 模式 | 首帧 | 帧率 | p50 / p95 | 绘制调用 | 三角形 | 渲染器报告的内存 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| WebGPU 标准 | 1834 ms | 60.0 | 17 / 19 ms | 541 | 2,885,728 | 314.0 MiB |
| WebGPU 轻量 | 2510 ms | 60.0 | 17 / 19 ms | 274 | 1,492,521 | 303.8 MiB |
| WebGL2 | 1795 ms | 60.0 | 17 / 18 ms | 275 | 1,504,289 | 292.1 MiB |

执行 `pnpm build` 和 `node --experimental-strip-types --test tools/test-lightvolume.mjs`。后者检查探针中心、方向与有限值、遮挡和重复烘焙。实机检查还覆盖了集市、面包房、林间雪径、木屋、冰湖栈桥与全景。

## 第一轮记录的限制

1. 近景人物的脸、头发和衣物仍是程序化几何体。优先用有授权的骨骼模型替换，保留远处的实例批次。
2. 林木近景能看到枝叶卡片，店铺有重复感。为近处的树准备分级网格，在少量可接近的橱窗后布置真实室内几何。
3. 轻量模式的显存占用仍接近标准模式。本阶段已按距离加载道具，手机和集成显卡的画质预算仍需实测。

## 生成纹理记录

以下为此前制作的两张本地纹理的原始提示词。

### interiors.png

```text
Make a square, edge-to-edge, photorealistic game texture atlas of FOUR separate warm interior backdrops for parallax mapping behind windows in a real snowy Bavarian alpine old town at Christmas. EXACTLY 2x2 equal square photographs, no gutters, no frames, no margins. Each photograph looks straight ahead horizontally into a different room from a few metres away, natural perspective, all four corners full bleed. We will add the actual window frames and glass separately in 3D so NO exterior or window frame in the foreground. Golden amber practical lights with deep amber-brown shadows, warm illuminated cream plaster back walls, believable cozy lived-in interiors, high dynamic range, strong bright natural lighting inside, intricate architectural detail. TOP LEFT: book-lined oak chalet living room with a glowing linen lampshade, shelf, clock and a Christmas tree to the right. TOP RIGHT: golden warmly illuminated pastry shop interior with rows of bread on shelves, garlands, hanging antique brass and milk glass globe lights and a counter. BOTTOM LEFT: softly glowing, partly drawn warm cream sheer lace curtains lit from behind with shadows in the folds and a potted plant silhouette and candles at bottom. BOTTOM RIGHT: old European post office full of ranks of dark wooden letter cubbies, hanging warm glass pendant lamps, parcels, holiday garland. Keep it clean and sharp like four DSLR photographs. Zero people, text or logos.
```

### fir.png

```text
Photographic texture asset for high fidelity 3D foliage. One isolated single botanically accurate dense Nordmann fir Christmas tree branch, a wide flat triangular spray, viewed from directly above, on a truly transparent canvas with real alpha. Square texture. IMPORTANT orientation: the woody cut stem enters at TOP CENTER, extends vertically down, the living pointed green tip points to BOTTOM CENTER, the many lateral twigs fan out left and right from broad shoulders near the top third and curve gently downward towards the bottom. It fills the full square as much as possible, but all needles in frame. A rich realistic spruce green with dark inner foliage, hints of blue silver, emerald highlights on fresh new growth, very fine crisp individually visible needles clustered in full bushy fronds, irregularly spaced. A light dusting of fresh white frost on SOME needles, maybe 8% of the branch surface, small patches, no large snow. Diffuse outdoor natural lighting, no cast shadows, no decoration or pine cones or berries, no objects, no text, no glow or outline. Sharp focus across the whole branch, real high-resolution macro botanical photography, usable alpha between twigs.
```
