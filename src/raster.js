/* 遮页 · 裁切、实色覆盖、扁平化、编码与回读。无上传、存储或下载副作用。 */
(() => {
  'use strict';

  const MAX_SIDE = 8192;
  const MAX_PIXELS = 16_000_000;
  const STRIP_PIXELS = 262144;
  const fail = message => { throw new Error(message); };

  function sourceSize(source) {
    let width, height;
    if (source instanceof HTMLImageElement) {
      if (!source.complete) fail('图片还没有加载完毕。');
      width = source.naturalWidth;
      height = source.naturalHeight;
    } else if (source instanceof HTMLCanvasElement ||
               (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) ||
               (typeof OffscreenCanvas !== 'undefined' && source instanceof OffscreenCanvas)) {
      width = source.width;
      height = source.height;
    } else {
      fail('请使用已解码的图片或画布。');
    }
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
      fail('无法读取图片尺寸，请重新选择图片。');
    }
    if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
      fail('原图长边不能超过 8192 像素，总像素不能超过 1600 万。');
    }
    return { width, height };
  }

  function rectangle(value, width, height, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(label + '无效。');
    const { x, y, w, h } = value;
    if (![x, y, w, h].every(Number.isSafeInteger)) fail(label + '的坐标与尺寸必须是整数像素。');
    if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > width || y + h > height) {
      fail(label + '必须完整位于原图内，宽高至少为 1 像素。');
    }
    return { x, y, w, h };
  }

  // 在任何异步步骤之前保存几何快照。所有输入均以原图左上角为原点。
  function plan(source, crop, masks) {
    const { width, height } = sourceSize(source);
    const area = crop === null ? { x: 0, y: 0, w: width, h: height } :
      rectangle(crop, width, height, '裁切框');
    if (!Array.isArray(masks)) fail('请提供遮挡框列表。');
    const layers = [];
    for (const item of masks) {
      const box = rectangle(item, width, height, '遮挡框');
      const color = item.color;
      if (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)) {
        fail('遮挡颜色必须为不含透明度的六位十六进制颜色，例如 #132838。');
      }
      const left = Math.max(box.x - area.x, 0);
      const top = Math.max(box.y - area.y, 0);
      const right = Math.min(box.x + box.w - area.x, area.w);
      const bottom = Math.min(box.y + box.h - area.y, area.h);
      if (left < right && top < bottom) {
        layers.push({ left, top, right, bottom, color, rgb: parseInt(color.slice(1), 16) });
      }
    }
    if (!layers.length) fail('裁切范围内没有可见遮挡。请先添加遮挡框或调整裁切范围。');
    return { area, layers };
  }

  function context(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
    if (!ctx) fail('浏览器无法分配画布，请缩小原图后重试。');
    ctx.imageSmoothingEnabled = false;
    return ctx;
  }

  function dispose(ctx) {
    ctx.canvas.width = 1;
    ctx.canvas.height = 1;
  }

  function paint(ctx, source, area, layers) {
    const { x, y, w, h } = area;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, x, y, w, h, 0, 0, w, h);
    for (const { left, top, right, bottom, color } of layers) {
      ctx.fillStyle = color;
      ctx.fillRect(left, top, right - left, bottom - top);
    }
  }

  // 仅写 PNG 签名、IHDR、IDAT、IEND。每块由长度、类型、正文与 PNG 校验值组成。
  const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit++) {
      value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    }
    return value;
  });

  function be32(number) {
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, number);
    return bytes;
  }

  function pngChunk(type, data) {
    const label = new TextEncoder().encode(type);
    let crc = 0xffffffff;
    for (const bytes of [label, data]) {
      for (let i = 0; i < bytes.length; i++) {
        crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255];
      }
    }
    return [be32(data.length), label, data, be32(crc ^ 0xffffffff)];
  }

  function stripHeight(width, height) {
    return Math.min(height, Math.max(1, Math.floor(STRIP_PIXELS / width)));
  }

  // PNG Sub 过滤。只保留裁切后、已经铺白并完成遮挡的三个颜色通道。
  function readRows(ctx, width, y, rows) {
    const rgba = ctx.getImageData(0, y, width, rows).data;
    const bytes = new Uint8Array((width * 3 + 1) * rows);
    let at = 0, out = 0;
    for (let row = 0; row < rows; row++) {
      bytes[out++] = 1;
      let red = 0, green = 0, blue = 0;
      for (let col = 0; col < width; col++, at += 4) {
        if (rgba[at + 3] !== 255) fail('画布存在未铺平的透明像素，已停止导出。');
        bytes[out++] = rgba[at] - red;
        bytes[out++] = rgba[at + 1] - green;
        bytes[out++] = rgba[at + 2] - blue;
        red = rgba[at];
        green = rgba[at + 1];
        blue = rgba[at + 2];
      }
    }
    return bytes;
  }

  async function encode(ctx, width, height) {
    if (typeof CompressionStream !== 'function' || typeof ReadableStream !== 'function') {
      fail('此浏览器缺少本机 PNG 压缩能力，请使用新版浏览器。');
    }
    let y = 0;
    const rows = stripHeight(width, height);
    const raw = new ReadableStream({
      pull(controller) {
        const n = Math.min(rows, height - y);
        controller.enqueue(readRows(ctx, width, y, n));
        y += n;
        if (y === height) controller.close();
      }
    });
    const payload = raw.pipeThrough(new CompressionStream('deflate'));
    const compressed = new Uint8Array(await new Response(payload).arrayBuffer());
    const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    // 每通道 8 位，颜色类型 2，RGB，无透明度、索引色、隔行扫描或额外信息块。
    const header = new Uint8Array([...be32(width), ...be32(height), 8, 2, 0, 0, 0]);
    return new Blob([
      signature,
      ...pngChunk('IHDR', header),
      ...pngChunk('IDAT', compressed),
      ...pngChunk('IEND', new Uint8Array(0))
    ], { type: 'image/png' });
  }

  // 重新解码最终文件，保留原尺寸，不读回用于编码的画布。
  async function decode(blob) {
    if (typeof createImageBitmap === 'function') {
      const image = await createImageBitmap(blob);
      return { image, close: () => image.close() };
    }
    const url = URL.createObjectURL(blob);
    const image = new Image();
    try {
      image.src = url;
      await image.decode();
      return { image, close: () => URL.revokeObjectURL(url) };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }

  function verify(image, width, height, layers) {
    if ((image.naturalWidth || image.width) !== width || (image.naturalHeight || image.height) !== height) {
      fail('回读尺寸不一致，已停止导出。');
    }
    // 每条扫描线使用独立的期望值，覆盖边界处更新。高位标志让纯黑与未遮挡可区分。
    const boundaries = new Set(layers.flatMap(layer => [layer.top, layer.bottom]));
    const expected = new Uint32Array(width);
    const rows = stripHeight(width, height);
    const ctx = context(width, rows);
    let maskedPixels = 0;
    try {
      for (let start = 0; start < height; start += rows) {
        const n = Math.min(rows, height - start);
        ctx.clearRect(0, 0, width, n);
        ctx.drawImage(image, 0, start, width, n, 0, 0, width, n);
        const bytes = ctx.getImageData(0, 0, width, n).data;
        let pos = 0;
        for (let y = start; y < start + n; y++) {
          if (boundaries.has(y)) {
            expected.fill(0);
            for (const { left, right, top, bottom, rgb } of layers) {
              if (y >= top && y < bottom) expected.fill(0x1000000 | rgb, left, right);
            }
          }
          for (let x = 0; x < width; x++, pos += 4) {
            if (bytes[pos + 3] !== 255) fail('导出图仍有透明像素，已停止导出。');
            if (!expected[x]) continue;
            const actual = (bytes[pos] << 16) | (bytes[pos + 1] << 8) | bytes[pos + 2];
            if (actual !== (expected[x] & 0xffffff)) fail('遮挡颜色回读不一致，已停止导出。');
            maskedPixels++;
          }
        }
      }
    } finally {
      dispose(ctx);
    }
    if (!maskedPixels) fail('回读时没有检测到遮挡，已停止导出。');
    return maskedPixels;
  }

  async function freeze(source, crop, masks) {
    const { area, layers } = plan(source, crop, masks);
    const { w: width, h: height } = area;
    const ctx = context(width, height);
    let blob;
    try {
      paint(ctx, source, area, layers);
      blob = await encode(ctx, width, height);
    } catch (error) {
      if (error.name === 'SecurityError') fail('浏览器禁止读取这张图片，请改用本地文件。');
      if (error instanceof DOMException || error instanceof TypeError) {
        fail('浏览器无法完成图片编码，请重新选择本地图片或缩小尺寸。');
      }
      throw error;
    } finally {
      dispose(ctx);
    }
    let decoded;
    try {
      decoded = await decode(blob);
      const maskedPixels = verify(decoded.image, width, height, layers);
      return Object.freeze({ blob, width, height, maskedPixels, visibleMasks: layers.length, verified: true });
    } catch (error) {
      if (!decoded || error instanceof DOMException || error instanceof TypeError) {
        fail('无法重新读取导出的 PNG，已停止导出。');
      }
      throw error;
    } finally {
      decoded?.close();
    }
  }

  window.OpaqueRaster = Object.freeze({ freeze });
})();
