# 遮页的扁平化导出

[查看引擎源码](../src/raster.js) · [运行浏览器测试](../tests/raster.html) · [包含 1600 万像素测试](../tests/raster.html?stress=1)

遮页把用户手动画出的实色框写进一张新 PNG。导出前，它会重新打开这张 PNG，逐个核对框内像素。框以外的文字、头像、边缘或倒影仍可能透露信息。分享前，请在导出的成品上检查遮挡范围，并确认分享的是新副本。

## 接口

在同一页面中先加载 `src/raster.js`，再调用以下函数。示例中的 `source` 为已解码且至少 480 × 300 像素的图片或画布。

```js
const crop = { x: 20, y: 20, w: 460, h: 280 };
const layers = [
  { x: 10, y: 42, w: 100, h: 20, color: '#132838' },
  { x: 90, y: 42, w: 60, h: 20, color: '#000000' }
];
try {
  const output = await window.OpaqueRaster.freeze(source, crop, layers);
  // output.width === 460，output.height === 280
  // output.visibleMasks === 2，output.maskedPixels === 2600
  // output.verified === true，output.blob 是可预览或另存的 PNG。
} catch (error) {
  // 在界面用 textContent 呈现 error.message，保留编辑状态供调整。
}
```

- `source` 支持同一窗口的 `HTMLImageElement`、`ImageBitmap`、`HTMLCanvasElement` 和浏览器支持的 `OffscreenCanvas`。图片使用浏览器解码后的固有尺寸，画布使用像素尺寸。请让预览与导出共享同一份静态像素源，避免动态图片帧或方向不同。
- `crop` 为 `null` 时使用整幅原图。裁切框与各个遮挡框的坐标都相对原图左上角，向右、向下为正，范围从左上角开始，不包含右、下边界。坐标必须为非负整数，宽高至少 1 像素，整个矩形必须在原图内。
- `masks` 中每个框都需提供 `#RRGGBB` 格式的实色，大小写均可。框可以部分或全部位于裁切范围外。后绘制的框覆盖前面的框。
- `visibleMasks` 统计与裁切范围有正面积交集的框，包含后来被其他框完全盖住的框。`maskedPixels` 统计裁切内遮挡的并集面积，每个像素只计一次。
- 不满足尺寸或颜色要求、没有框与裁切区域相交、浏览器拒绝读图、编码失败、回读尺寸或颜色不一致时，Promise 会拒绝。失败时不要改用原图作为下载文件。
- 点击导出时同步复制裁切范围像素和框参数。异步操作期间应锁定导出按钮。若允许继续编辑，请在编辑版本改变时作废旧预览和下载链接。调用方负责释放自行创建的对象地址。

## 文件处理

1. 以整数像素选取裁切区域，使用 sRGB 画布、纯白底色、一比一绘制和实色矩形覆盖。导出器仅写入处理后的像素，不附带原始文件或编辑记录。
2. 按行读取已处理像素，确认每个像素都完全不透明。生成 RGB8 PNG，固定使用 Sub 行过滤和浏览器的 deflate 压缩。文件仅包含 PNG 签名和 `IHDR`、`IDAT`、`IEND` 三种数据块。无透明通道、原图附加记录、文字、缩略图、色彩配置文件或尾随字节。
3. 使用浏览器重新解码最终 Blob。另按画框顺序计算每行的预期实色，核对遮挡像素、整图不透明度与尺寸。通过后才把 Blob 返回调用方。

引擎不联网、不访问剪贴板、不写浏览器存储，也不自行发起下载。浏览器、操作系统和文件分享渠道各自的缓存与历史记录不由本函数管理。它不会擦除原始文件，也不会识别框外遗漏的信息。纯色与原背景相同也可以通过像素核对。

## 运行与复验

原图长边上限为 8192 像素，面积上限为 1600 万像素，两项同时适用。测试页在现代浏览器中可直接从本地打开。需要 Canvas 2D、CompressionStream、ReadableStream 及可解码 PNG 的浏览器。缺少 `createImageBitmap` 时会改用临时对象地址回读。页面内容安全策略需支持加载本地脚本与 `blob:` 图片。

默认测试使用程序生成的图案，检查交叠、几何边界、原图透明度、伪造的文字记录、输入快照、修改被遮挡或裁切掉的像素后输出字节不变、拒绝无效颜色和模拟回读失败等情况。上限测试额外创建一幅 4000 × 4000 的图案，内存紧张的设备可能无法完成。

实现参考 [W3C PNG 第三版](https://www.w3.org/TR/png-3/)与 [MDN CompressionStream](https://developer.mozilla.org/en-US/docs/Web/API/CompressionStream/CompressionStream)，不引入外部运行库。
