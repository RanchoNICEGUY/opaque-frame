/* 遮页 · 只处理传入的本地 Blob。先检查格式、尺寸和帧数，再交给浏览器解码。 */
(() => {
  'use strict';
  const MAX_BYTES = 24 * 1024 * 1024;
  const MAX_SIDE = 8192, MAX_PIXELS = 16_000_000;
  const INVALID = '图片结构不完整或格式不受支持。请另存为静态 PNG、JPEG 或 WebP 再试。';
  const MANY = '请先将动图、多帧或实况照片另存为一张静态图片。';
  const ORIENTATION = '无法确定图片方向。请先在本机将图片按正确方向另存一份。';
  const DECODE = '浏览器没有成功解码这张图片。请另存为 PNG 或 JPEG 再试。';
  class InputError extends Error {}
  const fail = (message = INVALID) => { throw new InputError(message); };
  function size(width, height) {
    if (!width || !height) fail();
    if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
      fail('图片长边不能超过 8192 像素，总像素不能超过 1600 万。');
    }
    return { width, height };
  }
  function tag(data, offset, length = 4) {
    return String.fromCharCode(...data.subarray(offset, offset + length));
  }
  // 只检查 EXIF 主图目录中的 Orientation，不跟随缩略图或位置目录的指针。
  function orientation(bytes) {
    if (tag(bytes, 0, 6) === 'Exif\0\0') bytes = bytes.subarray(6);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const order = tag(bytes, 0, 2), le = order === 'II';
    if (bytes.length < 8 || (!le && order !== 'MM') || view.getUint16(2, le) !== 42) fail(ORIENTATION);
    const start = view.getUint32(4, le);
    if (start < 8 || start + 2 > bytes.length) fail(ORIENTATION);
    const count = view.getUint16(start, le);
    if (start + 2 + count * 12 > bytes.length) fail(ORIENTATION);
    let direction = 0;
    for (let i = 0; i < count; i++) {
      const at = start + 2 + i * 12;
      if (view.getUint16(at, le) !== 0x0112) continue;
      if (direction || view.getUint16(at + 2, le) !== 3 ||
          view.getUint32(at + 4, le) !== 1) fail(ORIENTATION);
      direction = view.getUint16(at + 8, le);
      if (direction < 1 || direction > 8) fail(ORIENTATION);
    }
    return direction;
  }

  // 遇到方向信息时移除解码副本中的对应块。原始文件始终不变。
  function inspect(data) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const total = data.length;
    let exif = 0, segments = 0;
    const omit = [];
    function section() {
      if (++segments > 65_536) fail('图片分段过多。请先重新保存为静态图片。');
    }
    function readExif(start, end) {
      // 部分浏览器导出的 EXIF 只有色彩或尺寸。没有方向的块不参与方向判定。
      const label = orientation(data.subarray(start, end));
      if (exif && label) fail(ORIENTATION);
      if (label) exif = label;
    }
    function finish(kind, shape) {
      let seen = 0, kept = 0;
      for (const [begin, end] of omit) {
        if (seen !== kept) data.copyWithin(kept, seen, begin);
        kept += begin - seen;
        seen = end;
      }
      if (kept !== seen) data.copyWithin(kept, seen);
      const bytes = data.subarray(0, kept + total - seen);
      if (kind === 'webp') view.setUint32(4, bytes.length - 8, true);
      return { ...shape, kind, bytes, direction: exif || 1 };
    }
    if (tag(data, 0, 8) === '\x89PNG\r\n\x1a\n') {
      let shape, pixels = false, afterData = false;
      for (let at = 8; at + 12 <= total;) {
        section();
        const n = view.getUint32(at), type = tag(data, at + 4);
        const body = at + 8, end = body + n + 4;
        if (end > total) fail();
        if (type === 'acTL' || type === 'fcTL' || type === 'fdAT') fail(MANY);
        if (type === 'IHDR') {
          if (at !== 8 || n !== 13) fail();
          shape = size(view.getUint32(body), view.getUint32(body + 4));
        } else if (!shape) fail();
        if (type === 'IDAT') {
          if (afterData) fail();
          pixels = true;
        } else if (pixels) afterData = true;
        if (type === 'eXIf') {
          readExif(body, body + n);
          omit.push([at, end]);
        }
        if (type === 'IEND') {
          if (end !== total) fail(MANY);
          if (n || !pixels) fail();
          return finish('png', shape);
        }
        at = end;
      }
      fail();
    }

    if (tag(data, 0, 2) === '\xff\xd8') {
      let shape, at = 2, scan = false;
      while (at < total) {
        section();
        const begin = at;
        if (data[at] !== 0xff) fail();
        while (data[at] === 0xff) at++;
        const code = data[at++];
        if (code === 0xd8) fail(MANY);
        if (code === 0xd9) {
          if (at !== total) fail(MANY);
          if (!scan || !shape) fail();
          return finish('jpeg', shape);
        }
        if (!code || at + 2 > total || code < 0xc0 || (code >= 0xd0 && code <= 0xd7)) fail();
        const n = view.getUint16(at), body = at + 2, end = at + n;
        if (n < 2 || end > total) fail();
        if (code >= 0xc0 && code <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(code)) {
          if (shape) fail(MANY);
          if (code > 0xc2 || n < 8 || data[body] !== 8) fail('请将这张图片另存为常规或渐进式的 8 位 JPEG。');
          shape = size(view.getUint16(body + 3), view.getUint16(body + 1));
        }
        if (code === 0xdc || code === 0xde) fail();
        if (code === 0xe2 && n >= 6 && tag(data, body) === 'MPF\0') fail(MANY);
        if (code === 0xe1) {
          if (n >= 8 && tag(data, body, 6) === 'Exif\0\0') readExif(body, end);
          omit.push([begin, end]);
        }
        at = end;
        if (code === 0xda) {
          if (!shape || n < 6) fail();
          scan = true;
          // 跳过压缩数据、字节填充和重启标记，继续查找后续扫描或文件尾。
          while (at < total) {
            at = data.indexOf(0xff, at);
            if (at === -1 || at + 1 >= total) fail();
            let next = at + 1;
            while (data[next] === 0xff) next++;
            if (data[next] !== 0 && !(data[next] >= 0xd0 && data[next] <= 0xd7)) break;
            at = next + 1;
          }
        }
      }
      fail();
    }

    if (tag(data, 0) === 'RIFF' && tag(data, 8) === 'WEBP') {
      if (view.getUint32(4, true) + 8 !== total) fail();
      let extended, shape, at = 12;
      while (at < total) {
        section();
        if (at + 8 > total) fail();
        const type = tag(data, at), n = view.getUint32(at + 4, true);
        const body = at + 8, end = body + n + (n & 1);
        if (end > total) fail();
        if (type === 'ANIM' || type === 'ANMF') fail(MANY);
        if (type === 'VP8X') {
          if (at !== 12 || n !== 10) fail();
          if (data[body] & 0x02) fail(MANY);
          const u24 = i => data[i] | (data[i + 1] << 8) | (data[i + 2] << 16);
          extended = size(1 + u24(body + 4), 1 + u24(body + 7));
          data[body] &= ~0x0c; // EXIF、XMP 不传给图像解码器。
        }
        if (type === 'VP8 ' || type === 'VP8L') {
          if (shape) fail(MANY);
          if (type === 'VP8 ') {
            if (n < 10 || data[body] & 1 || tag(data, body + 3, 3) !== '\x9d\x01\x2a') fail();
            shape = size(view.getUint16(body + 6, true) & 0x3fff, view.getUint16(body + 8, true) & 0x3fff);
          } else {
            if (n < 5 || data[body] !== 0x2f) fail();
            const packed = view.getUint32(body + 1, true);
            if (packed >>> 29) fail();
            shape = size(1 + (packed & 0x3fff), 1 + ((packed >>> 14) & 0x3fff));
          }
        }
        if (type === 'EXIF' || type === 'XMP ') {
          if (type === 'EXIF') readExif(body, body + n);
          omit.push([at, end]);
        }
        at = end;
      }
      if (!shape || (extended && (shape.width !== extended.width || shape.height !== extended.height))) fail();
      return finish('webp', shape);
    }
    if (tag(data, 0, 3) === 'GIF') fail(MANY);
    fail('只支持静态 PNG、JPEG 和 WebP。SVG、GIF 等格式请先转换。');
  }

  function handle(source, release) {
    let alive = true;
    return { source, dispose() {
      if (alive) { alive = false; release(); }
    }};
  }
  async function decode(blob, width, height) {
    const image = new Image(), url = URL.createObjectURL(blob);
    const resource = handle(image, () => {
      image.removeAttribute('src');
      URL.revokeObjectURL(url);
    });
    try {
      image.src = url;
      await image.decode();
      if (image.naturalWidth !== width || image.naturalHeight !== height) fail(ORIENTATION);
      return resource;
    } catch (error) {
      resource.dispose();
      throw error;
    }
  }
  async function orient(resource, metadata) {
    const { width: w, height: h, direction: d } = metadata;
    if (d === 1) return { ...resource, width: w, height: h };
    const canvas = document.createElement('canvas');
    const width = canvas.width = d >= 5 ? h : w;
    const height = canvas.height = d >= 5 ? w : h;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) fail('内存不足，无法转正图片。请缩小图片后再试。');
      // 1 到 8 的 EXIF 方向。转置与镜像保持源像素网格，避免二次旋转。
      const transforms = {
        2: [-1, 0, 0, 1, w, 0], 3: [-1, 0, 0, -1, w, h],
        4: [1, 0, 0, -1, 0, h], 5: [0, 1, 1, 0, 0, 0],
        6: [0, 1, -1, 0, h, 0], 7: [0, -1, -1, 0, h, w],
        8: [0, -1, 1, 0, 0, w]
      };
      ctx.imageSmoothingEnabled = false;
      ctx.setTransform(...transforms[d]);
      ctx.drawImage(resource.source, 0, 0);
      resource.dispose();
      if (typeof createImageBitmap === 'function') {
        const bitmap = await createImageBitmap(canvas);
        return { ...handle(bitmap, () => bitmap.close()), width, height };
      }
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) fail(DECODE);
      return { ...await decode(blob, width, height), width, height };
    } finally {
      resource.dispose();
      canvas.width = canvas.height = 0;
    }
  }
  async function open(file) {
    if (!(file instanceof Blob)) fail('请选择一张本地图片。');
    if (!file.size) fail('文件是空的。请重新选择。');
    if (file.size > MAX_BYTES) fail('图片文件不能超过 24 MiB。请在本机缩小后再试。');
    let raw;
    try { raw = new Uint8Array(await file.arrayBuffer()); }
    catch { fail('未能读取所选文件。请确认文件在本机可用后重新选择。'); }
    let metadata;
    try { metadata = inspect(raw); }
    catch (error) { if (error instanceof InputError) throw error; fail(); }
    const { kind, bytes, width, height } = metadata;
    try {
      const original = await decode(new Blob([bytes], { type: 'image/' + kind }), width, height);
      return { kind, ...await orient(original, metadata) };
    } catch (error) {
      if (error instanceof InputError) throw error;
      fail(DECODE);
    }
  }
  window.OpaqueInput = Object.freeze({ open });
})();
