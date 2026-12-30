// 全部素材是四个实色色块，无真实图片、网络请求或本地持久化。
(async () => {
  'use strict';
  const results = [], urls = new Set();
  const large = new URLSearchParams(location.search).has('large');
  const open = window.OpaqueInput.open;
  const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
  let decodeCount = 0;
  URL.createObjectURL = blob => {
    const url = create(blob);
    urls.add(url);
    ++decodeCount;
    return url;
  };
  URL.revokeObjectURL = url => { urls.delete(url); revoke(url); };
  function check(value, message) { if (!value) throw new Error(message); }
  async function test(label, run) {
    try {
      await run();
      check(!urls.size, '没有释放对象地址');
      results.push({ label, ok: true });
    } catch (error) {
      results.push({ label, ok: false, error: error.message });
      for (const url of urls) URL.revokeObjectURL(url);
    }
  }
  function refuse(label, input, pattern, beforeDecode = true) {
    return test(label, async () => {
      const oldCount = decodeCount;
      let error;
      try {
        const file = input instanceof Uint8Array ? new Blob([input], { type: 'image/png' }) : input;
        (await open(file)).dispose();
      } catch (caught) { error = caught; }
      check(error && pattern.test(error.message), error?.message || '应当拒绝输入');
      if (beforeDecode) check(decodeCount === oldCount, '应当在解码前拒绝');
    });
  }
  const u8 = (...args) => new Uint8Array(args);
  const unbase = text => Uint8Array.from(atob(text), ch => ch.charCodeAt(0));
  const text = value => new TextEncoder().encode(value);
  function concat(...buffers) {
    const out = new Uint8Array(buffers.reduce((n, b) => n + b.length, 0));
    let at = 0;
    for (const b of buffers) { out.set(b, at); at += b.length; }
    return out;
  }
  function word(value, little = false, size = 4) {
    const b = new Uint8Array(size);
    const dv = new DataView(b.buffer);
    if (size === 2) dv.setUint16(0, value, little);
    else dv.setUint32(0, value, little);
    return b;
  }
  function exif(n, le) {
    const s = v => word(v, le, 2), i = v => word(v, le);
    return concat(text(le ? 'II' : 'MM'), s(42), i(8), s(1), s(0x112), s(3), i(1), s(n), s(0), i(0));
  }
  function jpegPart(file, code, payload) {
    return concat(file.slice(0, 2), u8(255, code), word(payload.length + 2, false, 2), payload, file.slice(2));
  }
  function pngPart(file, name, payload) {
    let crc = -1;
    const data = concat(text(name), payload);
    for (const byte of data) {
      crc ^= byte;
      for (let i = 0; i < 8; ++i) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return concat(file.slice(0, 33), word(payload.length), data, word(~crc), file.slice(33));
  }
  function riff(...chunks) {
    const body = concat(text('WEBP'), ...chunks);
    return concat(text('RIFF'), word(body.length, true), body);
  }
  function chunk(kind, data) {
    return concat(text(kind), word(data.length, true), data, new Uint8Array(data.length & 1));
  }
  const vp8x = (flags, w = 40, h = 24) => chunk('VP8X',
    concat(u8(flags, 0, 0, 0), word(w - 1, true).slice(0, 3), word(h - 1, true).slice(0, 3)));
  // 使用下方四象限图分别生成的 VP8、无损 VP8L 与渐进式 JPEG。
  const vp8 = unbase('VlA4IKoAAADwBgCdASooABgAPhUIg0EhBqkABABRLIAY5HK/M/wg/SXeAYID8QPYB/APwAu//cAN4W/gAH5/AYy/M0H5Vz9gAP772Tz+2fn/+DE9BfOcshOt9cWUTJD//3o6OvAMnGE/+Myl1ncH8Pjl/13WMkAMQZjz1jV/xdFuny9J3vBf+T/zBESGHLIQivErcAns98+FHvci//j/9n4PcqGfDOfGBRLLxj7erRAAAA==');
  const vp8l = unbase('VlA4TDwAAAAvJ8AFAB8gECAUKPLfIkkgggjd/hqzLCAQIA5k+I/Qo2H+4w2oaaAmYBoGk5jEZEdu/oj+T0BothmKbQA=');
  const progressive = unbase('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQIBAQEBAQIBAQECAgICAgICAgIDAwQDAwMDAwICAwQDAwQEBAQEAgMFBQQEBQQEBAT/2wBDAQEBAQEBAQIBAQIEAwIDBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAT/wgARCAAYACgDASIAAhEBAxEB/8QAFwABAQEBAAAAAAAAAAAAAAAAAAcJCP/EABgBAQADAQAAAAAAAAAAAAAAAAgGCQoE/9oADAMBAAIQAxAAAAGBp+47GerLZMeyh/T1A18QA/YVjT+idKNKDN+igH8u/8QAGxAAAgIDAQAAAAAAAAAAAAAAABAVFgQGBwj/2gAIAQEAAQUCWnOdJ05JhWYo5R355f8A/8QAKxEAAAMDCQkAAAAAAAAAAAAAAgMEAQcRBQYQEhMUGFWkAAgiIzaCs9PU/9oACAEDAQE/AcUbis80yz59t6aYM7XwP3l14rukl7kZXdrE6uWVXskacgzlnjKNDVNKGHiAyMIsiFrGtw7PjyfUJffRMTpVL3+QdH//xAAvEQAAAgUGDwAAAAAAAAAAAAABAwIEBhETAAUHEBIiCBYYJCczOFRVhKKktdLU/9oACAECAQE/AclunbgXcqf0SpR0ct2vMa2WbzkrwohessxCSzUL5VssXlpopXUhc9wuEBCWO7L7z0GetWHttYtXyPjVOr//xAApEAAAAwQIBwAAAAAAAAAAAAAAEBQGERPiAgUSIzQ1o6RCYYOEocPE/9oACAEBAAY/AirHpe08LrSjC60oaC8RIkvApiRFPOi51jyMz2U4zPZTm1/Yfaf/xAAZEAACAwEAAAAAAAAAAAAAAAARICFR4fD/2gAIAQEAAT8hciLu82hNBLqpf//aAAwDAQACAAMAAAAQADAAAA//xAAUEQEAAAAAAAAAAAAAAAAAAAAg/9oACAEDAQE/EE4FrOwAP+MA9//EABgRAAIDAAAAAAAAAAAAAAAAAAABIDHw/9oACAECAQE/EBZ1jpgi2VAiBK3/xAAUEAEAAAAAAAAAAAAAAAAAAAAw/9oACAEBAAE/EHZmGaBo/wC//9k=');
  function make() {
    const c = document.createElement('canvas');
    c.width = 40; c.height = 24;
    const ctx = c.getContext('2d');
    ['#f02422','#1fe834','#1e32e6','#f3e826'].forEach((color,n)=>{
      ctx.fillStyle = color;
      ctx.fillRect(20 * (n % 2), n < 2 ? 0 : 12, 20, 12);
    });
    return c;
  }
  async function encode(canvas, mime) {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, mime, 1));
    check(blob && blob.type === mime, '测试画布无法编码 ' + mime);
    return new Uint8Array(await blob.arrayBuffer());
  }
  function verifyImage(image, kind, direction = 1) {
    const { width, height, source } = image;
    check(image.kind === kind, '没有按文件头识别格式');
    check(width === (direction > 4 ? 24 : 40) && height === (direction > 4 ? 40 : 24), '方向或尺寸错误');
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, 0, 0);
    const expected = ['', 'RGBY', 'GRYB', 'YBGR', 'BYRG', 'RBGY', 'BRYG', 'YGBR', 'GYRB'];
    const got = [[1, 1], [3, 1], [1, 3], [3, 3]].map(([x, y]) => {
      const [r, g, b, a] = ctx.getImageData(width * x / 4, height * y / 4, 1, 1).data;
      check(a === 255, '不应丢失像素');
      if (r > 160 && g > 160 && b < 100) return 'Y';
      if (r > 160 && g < 100 && b < 100) return 'R';
      if (g > 160 && r < 100 && b < 100) return 'G';
      if (b > 160 && r < 100 && g < 100) return 'B';
      return '?';
    }).join('');
    check(got === expected[direction], '四角色序应为 ' + expected[direction] + '，实际 ' + got);
  }
  function accept(name, data, kind, direction = 1) {
    return test(name, async () => {
      const file = new File([data], '合成图.svg', { type: 'image/svg+xml' });
      const result = await open(file);
      try { verifyImage(result, kind, direction); }
      finally { result.dispose(); result.dispose(); }
      const original = new Uint8Array(await file.arrayBuffer());
      check(data.length === original.length && data.every((v, i) => original[i] === v), '文件内容意外改变');
    });
  }
  try {
    const png = await encode(make(), 'image/png');
    const jpeg = await encode(make(), 'image/jpeg');
    await accept('PNG · 文件名和 MIME 错误', png, 'png');
    await accept('JPEG · 常规', jpeg, 'jpeg');
    await accept('JPEG · 渐进式多次扫描', progressive, 'jpeg');
    await accept('WebP · 有损', riff(vp8), 'webp');
    await accept('WebP · 无损', riff(vp8l), 'webp');
    const prefixed = tiff => concat(text('Exif\0\0'), tiff);
    const emptyDirectory = concat(text('MM'), word(42,false,2), word(8), word(0,false,2), word(0));
    await accept('不含方向的元数据与显式方向共存', jpegPart(
      jpegPart(jpeg, 0xe1, prefixed(emptyDirectory)), 0xe1, prefixed(exif(8, false))), 'jpeg', 8);
    for (let i = 1; i <= 8; ++i) {
      const tiff = exif(i, i % 2 === 0);
      await accept('JPEG 方向 ' + i, jpegPart(jpeg, 0xe1, prefixed(tiff)), 'jpeg', i);
      await accept('PNG 方向 ' + i, pngPart(png, 'eXIf', tiff), 'png', i);
      await accept('WebP 方向 ' + i, riff(vp8x(12), i % 2 ? vp8 : vp8l,
        chunk('EXIF', i % 2 ? prefixed(tiff) : tiff), chunk('XMP ', text('x'))), 'webp', i);
    }
    await test('无 ImageBitmap 时转向为可绘制的图像', async () => {
      const old = window.createImageBitmap;
      try {
        window.createImageBitmap = undefined;
        const image = await open(new Blob([jpegPart(jpeg, 0xe1, prefixed(exif(6, true)))]));
        try {
          check(image.source instanceof HTMLImageElement, '未走后备路径');
          verifyImage(image, 'jpeg', 6);
        } finally { image.dispose(); }
      } finally { window.createImageBitmap = old; }
    });
    await test('并行读入和独立释放', async () => {
      const [a, b] = await Promise.all([open(new Blob([png])), open(new Blob([jpeg]))]);
      a.dispose(); a.dispose();
      try { verifyImage(b, 'jpeg'); } finally { b.dispose(); }
    });
    const invalid = /结构|格式|错误|无法|解码/;
    const many = /静态图片/;
    const tooLarge = /8192|1600/;
    await refuse('拒绝 URL 文本', 'file:demo', /本地图片/);
    await refuse('拒绝图片数组', [new Blob([png])], /本地图片/);
    await refuse('拒绝空文件', new Blob(), /空/);
    await refuse('拒绝 24 MiB 多一字节', new Blob([new Uint8Array(24 * 1024 * 1024 + 1)]), /24 MiB/);
    await refuse('拒绝 SVG 伪装成 PNG', text('<svg width="20" height="10"></svg>'), /SVG/);
    await refuse('拒绝 GIF', text('GIF89a'), /静态/);
    await refuse('拒绝 PNG 动画控制块', pngPart(png, 'acTL', concat(word(2), word(0))), many);
    await refuse('拒绝 PNG 帧控制块', pngPart(png, 'fcTL', new Uint8Array(26)), many);
    await refuse('拒绝 PNG 帧数据块', pngPart(png, 'fdAT', u8(0, 0, 0, 1)), many);
    await refuse('拒绝双重 PNG', concat(png, png), many);
    await refuse('拒绝拼接 JPEG', concat(jpeg, jpeg), many);
    await refuse('拒绝多图 JPEG', jpegPart(jpeg, 0xe2, text('MPF\0')), many);
    await refuse('拒绝动画 WebP 标记', riff(vp8x(2), vp8), many);
    await refuse('拒绝 WebP 动画控制块', riff(chunk('ANIM', u8(0)), vp8), many);
    await refuse('拒绝 WebP 帧块', riff(chunk('ANMF', u8(0)), vp8), many);
    await refuse('拒绝 WebP 重复图像', riff(vp8l, vp8), many);
    await refuse('拒绝截断 PNG', png.slice(0, -2), invalid);
    await refuse('拒绝截断 JPEG', jpeg.slice(0, -3), invalid);
    await refuse('拒绝截断 WebP', riff(vp8).slice(0, -2), invalid);
    await refuse('拒绝不完整 EXIF', jpegPart(jpeg, 0xe1, prefixed(text('IIII'))), /方向/);
    await refuse('拒绝非法 EXIF 值', pngPart(png, 'eXIf', exif(9, true)), /方向/);
    await refuse('拒绝多个方向块', riff(vp8x(8), vp8, chunk('EXIF', exif(1, false)), chunk('EXIF', exif(8, true))), /方向/);
    await refuse('拒绝 WebP 容器与位流尺寸冲突', riff(vp8x(0, 39), vp8), invalid);
    await refuse('拒绝超宽 WebP 容器', riff(vp8x(0, 8193), vp8), tooLarge);
    const spoof = (data, at, patch) => { const out = data.slice(); out.set(patch, at); return out; };
    await refuse('拒绝超宽 PNG', spoof(png, 16, word(8193)), tooLarge);
    await refuse('拒绝超高 PNG', spoof(png, 20, word(8193)), tooLarge);
    await refuse('拒绝总像素超上限 PNG', spoof(png, 16, concat(word(4000), word(4001))), tooLarge);
    await refuse('拒绝超宽 JPEG', concat(u8(255, 216, 255, 192, 0, 8, 8, 0, 1, 32, 1, 1)), tooLarge);
    await refuse('拒绝超宽 WebP 有损图像', riff(spoof(vp8, 14, word(8193, true, 2))), tooLarge);
    await refuse('拒绝超宽 WebP 无损图像', riff(spoof(vp8l, 9, word(8192, true))), tooLarge);
    await refuse('拒绝零宽 PNG', spoof(png, 16, word(0)), invalid);
    await refuse('拒绝无像素内容的 PNG', concat(png.slice(0, 33), png.slice(-12)), invalid);
    await refuse('解码失败也释放对象地址', riff(chunk('VP8 ', u8(0,0,0,157,1,42,40,0,24,0))), /解码/, false);
    if (large) {
      await test('长边上限 8192 和像素上限 1600 万', async () => {
        for (const [w, h] of [[8192, 2], [4000, 4000]]) {
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          const blob = await new Promise(resolve => canvas.toBlob(resolve));
          canvas.width = canvas.height = 0;
          const result = await open(blob);
          try { check(result.width === w && result.height === h, '不应拒绝上限'); }
          finally { result.dispose(); }
        }
      });
      await test('恰好 24 MiB 的有效 PNG', async () => {
        const extra = 24 * 1024 * 1024 - png.length - 12;
        const padded = new Blob([pngPart(png, 'frEe', new Uint8Array(extra))], { type: 'image/png' });
        check(padded.size === 24 * 1024 * 1024, '合成尺寸有误');
        const result = await open(padded);
        try { verifyImage(result, 'png'); } finally { result.dispose(); }
      });
    }
  } catch (e) {
    results.push({ label: '测试环境', ok: false, error: e.message });
  } finally {
    URL.createObjectURL = create; URL.revokeObjectURL = revoke;
    const failed = results.filter(row => !row.ok).length;
    const report = { large, total: results.length, failed, liveURLs: urls.size, results };
    document.getElementById('report').textContent = JSON.stringify(report, null, 2);
    document.documentElement.dataset.result = failed ? 'fail' : 'pass';
  }
})();
