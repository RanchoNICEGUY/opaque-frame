# 导入本地图片

打开 [导入测试页](../tests/input.html) 可直接检查当前浏览器。在「遮页」里选一张截图，应用会先读取文件头，再交给浏览器解码。文件名、扩展名和系统提供的 MIME 类型都可能有误，识别结果以文件内容为准。

## 可用范围

| 输入 | 处理 |
|---|---|
| PNG | 支持静态图片和透明通道。遇到 APNG 的动画控制块或帧块会停止 |
| JPEG | 支持常见 8 位顺序式和渐进式图片。检测到 MPF、第二张图或文件结束后仍有数据时停止 |
| WebP | 支持有损、无损和带扩展头的静态图。检查容器和图像数据的尺寸是否一致 |
| GIF、SVG、HEIC、AVIF、视频和其他格式 | 请先在本机选取需要的静态画面，另存为 PNG 或 JPEG |

每次打开一张图片。文件最多 24 MiB，长边最多 8192 像素，总面积最多 1600 万像素。三个上限同时生效。内存紧张的设备可能无法解码接近上限的图片。带动态照片、增益图或其他附加数据的 JPEG 可能触发多图检查，请另存为普通静态图。

程序读取主图 EXIF 的 1 到 8 号方向，支持镜像和旋转。它只从内存里的解码副本移除相应信息，再根据记录的方向转正一次。没有方向标签时，按文件中的像素顺序处理。遇到重复方向标签或读不完整的方向目录，将请你另存图片后再导入。颜色、透明度和 HDR 效果可能因浏览器的解码及色彩管理略有差异。打开后请先检查图像方向和四边，再开始遮挡。

## 接入

在页面内用普通脚本加载 [input.js](../src/input.js)。内容安全策略须允许本地脚本和 `img-src 'self' blob:`。静态文件可从本机直接打开，无需构建或联网。

```html
<script src="src/input.js" defer></script>
```

```js
// 从用户选择的一张 File 或 Blob 获取可绘制图像。
async function drawSelected(file, canvas) {
  const image = await window.OpaqueInput.open(file);
  try {
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').drawImage(image.source, 0, 0);
    return image.kind;
  } finally {
    image.dispose();
  }
}
```

- `source` 可直接传给 `drawImage`。它是已解码的 `HTMLImageElement` 或完成方向调整的 `ImageBitmap`。
- `width`、`height` 是转正后的整数像素尺寸。裁切和遮挡均应使用这套坐标。
- `kind` 的值为 `png`、`jpeg` 或 `webp`。
- `dispose()` 同步释放对象地址或关闭位图，可以重复调用。示例在绘制一次后立即释放。编辑器如果还需重绘和导出，应在完成最后一次绘制或替换图片后释放。切换文件时先等新图片成功解码，再释放旧的。若选择动作相互交错，应释放已过期的返回值。
- 错误通过被拒绝的 Promise 返回，`error.message` 是可直接显示的中文提示。

输入模块只处理传入的本地文件，不联网、不写入浏览器存储、不修改原文件。关闭编辑前，原图仍然可在编辑器中使用。输入检查不保证遮挡范围完整。分享前要核对导出的成品并确认选中的是新文件。

## 复验

[常规测试](../tests/input.html) 含 65 项检查。[扩展测试](../tests/input.html?large=1) 在此基础上额外解码 8192 × 2、4000 × 4000 的 PNG 和恰好 24 MiB 的合成 PNG，共 67 项。扩展模式需要更多内存，适合在桌面浏览器运行。结束时查看页面结果中的 `failed` 和 `liveURLs`，两项均应为零。

[测试代码](../tests/input.test.js) 使用四种纯色组成的 40 × 24 图案。逐一对比 PNG、JPEG、WebP 八个方向的宽高和四角颜色，并检查拒绝无效输入时是否在解码前停止。测试页内置了相同图案的渐进式 JPEG、有损及无损 WebP 数据，便于在无法直接编码这些格式的浏览器中复现。
