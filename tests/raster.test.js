/* 仅生成几何测试图案，无文件选择、外部地址或持久存储。 */
(async () => {
  'use strict';
  const panel = document.getElementById('report');
  const cases = [];
  const result = { status: '运行中', cases, assertions: 0, inspectedPixels: 0 };
  const clock = performance.now();
  const freeze = (...args) => window.OpaqueRaster.freeze(...args);

  function check(pass, note) {
    result.assertions++;
    if (!pass) throw new Error(note);
  }
  function equal(actual, expected, note) {
    check(actual === expected, note + '，实际 ' + actual + '，预期 ' + expected);
  }
  async function rejects(action, part) {
    try {
      await action();
    } catch (error) {
      check(String(error.message).includes(part), '错误原因不符，' + error.message);
      return;
    }
    throw new Error('本应拒绝，' + part);
  }
  async function test(name, fn) {
    const from = result.assertions;
    panel.textContent = cases.length + ' 项已完成。正在检查' + name + '…';
    try {
      await fn();
      cases.push({ name, ok: true, assertions: result.assertions - from });
    } catch (error) {
      cases.push({ name, ok: false, assertions: result.assertions - from, error: error.message });
    }
  }

  const box = (x, y, w, h, color = '#132838') => ({ x, y, w, h, color });
  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  function pattern(w, h) {
    const c = canvas(w, h);
    const ctx = c.getContext('2d');
    const bitmap = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        bitmap.data.set([(x * 43 + y * 11) % 256, (x * 7 + y * 31) % 256, (y * 23 + x * 61) % 256, 255], 4 * (w * y + x));
      }
    }
    ctx.putImageData(bitmap, 0, 0);
    return c;
  }
  function asPng(c) {
    return new Promise((resolve, reject) => c.toBlob(b => b ? resolve(b) : reject(new Error('合成图案编码失败')), 'image/png'));
  }
  async function load(blob) {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    try {
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function pixels(out) {
    const image = await load(out.blob);
    const w = image.naturalWidth, h = image.naturalHeight;
    equal(w, out.width, '回读宽度');
    equal(h, out.height, '回读高度');
    const ctx = canvas(w, h).getContext('2d');
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, w, h).data;
  }
  function rgb(hex) {
    return [1, 3, 5].map(p => parseInt(hex.slice(p, p + 2), 16));
  }
  // 独立判定每个原图坐标最后命中的遮挡，无依赖引擎的裁切、排序和计数逻辑。
  async function inspect(out, source, crop, masks) {
    check(out.verified, '没有完成导出回读');
    check(Object.isFrozen(out), '导出结果可以被改写');
    equal(out.blob.type, 'image/png', 'MIME 类型');
    const area = crop || { x: 0, y: 0, w: source.width, h: source.height };
    equal(out.width, area.w, '导出宽度');
    equal(out.height, area.h, '导出高度');
    const stored = await pixels(out);
    const sourceData = source.getContext('2d').getImageData(0, 0, source.width, source.height).data;
    const seen = new Set();
    let covered = 0;
    const colors = masks.map(m => rgb(m.color));
    for (let y = 0; y < area.h; y++) {
      for (let x = 0; x < area.w; x++) {
        const sx = area.x + x, sy = area.y + y;
        let owner = -1;
        masks.forEach((m, i) => {
          if (sx >= m.x && sx < m.x + m.w && sy >= m.y && sy < m.y + m.h) {
            seen.add(i);
            owner = i;
          }
        });
        const input = (sy * source.width + sx) * 4;
        const output = (y * out.width + x) * 4;
        if (owner >= 0) covered++;
        const target = owner < 0 ? sourceData.subarray(input, input + 3) : colors[owner];
        if (stored[output + 3] !== 255 || target.some((v, i) => stored[output + i] !== v)) {
          throw new Error('像素不匹配 (' + x + ', ' + y + ')');
        }
        result.inspectedPixels++;
      }
    }
    equal(out.maskedPixels, covered, '去重面积');
    equal(out.visibleMasks, seen.size, '相交框数');
  }

  const art = pattern(13, 9);
  const primary = [box(0, 0, 7, 5), box(3, 2, 5, 5, '#000000'), box(6, 3, 7, 6, '#fF007F'), box(0, 8, 1, 1, '#ffffff')];
  const region = { x: 2, y: 1, w: 10, h: 7 };
  await test('多色交叠与裁切', async () => {
    const file = await freeze(art, region, primary);
    await inspect(file, art, region, primary);
    // 只供测试页离线复验，图像为上面的 10 × 7 合成像素。
    window.rasterProof = Array.from(new Uint8Array(await file.blob.arrayBuffer()));
  });
  await test('纯黑、纯白、完全覆盖、仅一像素与倒序', async () => {
    for (const masks of [
      [box(12, 8, 1, 1, '#000000')],
      [box(0, 0, 1, 1, '#FFFFFF')],
      [box(0, 0, 13, 9), box(0, 0, 13, 9, '#000000')],
      primary.slice().reverse()
    ]) await inspect(await freeze(art, null, masks), art, null, masks);
  });
  await test('手动合成半透明和完全透明区域铺白', async () => {
    const transparent = canvas(4, 1);
    const ctx = transparent.getContext('2d');
    const p = ctx.createImageData(4, 1);
    p.data.set([91, 49, 117, 0, 255, 0, 0, 128, 1, 2, 3, 255, 0, 0, 0, 0]);
    ctx.putImageData(p, 0, 0);
    const file = await freeze(transparent, null, [box(3, 0, 1, 1)]);
    const data = await pixels(file);
    equal(String(data), '255,255,255,255,255,127,127,255,1,2,3,255,19,40,56,255', '透明与实色结果');
    result.inspectedPixels += 4;
  });
  await test('导出点击后立即移动框、改色和更改原图', async () => {
    const other = pattern(13, 9);
    const area = { ...region };
    const layers = primary.map(m => ({ ...m }));
    const pending = freeze(other, area, layers);
    area.x = 1;
    layers[0].color = '#00ff00';
    layers[2].x = 0;
    layers.pop();
    other.getContext('2d').clearRect(0, 0, 13, 9);
    await inspect(await pending, art, region, primary);
  });

  function u32(n) {
    return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  }
  // 人工构造无害 tEXt 记录。测试读取时使用直接逐位校验，独立于导出器的查表实现。
  function crc(bytes) {
    let value = 0xffffffff;
    for (const byte of bytes) {
      value ^= byte;
      for (let n = 0; n < 8; n++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    }
    return (~value) >>> 0;
  }
  await test('不复制合成源图的文字记录和尺寸属性', async () => {
    const png = new Uint8Array(await (await asPng(art)).arrayBuffer());
    const title = 'OPAQUE-SYNTHETIC-MARKER-001';
    const entry = [...new TextEncoder().encode('tEXtTitle\0' + title)];
    const chunk = new Uint8Array([...u32(entry.length - 4), ...entry, ...u32(crc(entry))]);
    const annotated = new Blob([png.slice(0, 33), chunk, png.slice(33)], { type: 'image/png' });
    check((await annotated.text()).includes(title), '测试输入缺少文字标记');
    const image = await load(annotated);
    image.width = 1;
    image.height = 1;
    const file = await freeze(image, region, primary);
    await inspect(file, art, region, primary);
    check(!(await file.blob.text()).includes(title), '文字标记进入文件');
    const bytes = new Uint8Array(await file.blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    equal(bytes.slice(0, 8).join(), '137,80,78,71,13,10,26,10', '文件头');
    equal(bytes.slice(24, 29).join(), '8,2,0,0,0', 'PNG 应为 RGB8 且无透明通道');
    const types = [];
    let offset = 8;
    while (offset < bytes.length) {
      const size = view.getUint32(offset);
      const type = new TextDecoder().decode(bytes.slice(offset + 4, offset + 8));
      types.push(type);
      equal(view.getUint32(offset + 8 + size), crc(bytes.slice(offset + 4, offset + 8 + size)), '块校验 ' + type);
      offset += 12 + size;
    }
    equal(types.join(), 'IHDR,IDAT,IEND', '不允许元数据块');
    equal(offset, bytes.length, '不允许尾随记录');
  });


  await test('遮挡内及裁切外发生变化时成品逐字节相同', async () => {
    const modified = pattern(13, 9);
    const brush = modified.getContext('2d');
    brush.fillStyle = '#ffa41b';
    // 与第一份源图不同的部分全部在框内或裁切区域之外。
    for (const m of primary) brush.fillRect(m.x, m.y, m.w, m.h);
    brush.fillRect(0, 0, 13, 1);
    brush.fillRect(0, 8, 13, 1);
    brush.fillRect(0, 0, 2, 9);
    brush.fillRect(12, 0, 1, 9);
    const original = await freeze(art, region, primary);
    const changed = await freeze(modified, region, primary);
    const before = new Uint8Array(await original.blob.arrayBuffer());
    const after = new Uint8Array(await changed.blob.arrayBuffer());
    equal(before.join(), after.join(), '被剔除的内容改变了导出字节');
    await inspect(changed, modified, region, primary);
    // 对照组只改一个保留像素，证明两份成品确有区分能力。
    brush.fillRect(8, 1, 1, 1);
    const control = await freeze(modified, region, primary);
    const seen = new Uint8Array(await control.blob.arrayBuffer());
    check(before.join() !== seen.join(), '保留区域发生变化时文件仍然相同');
    await inspect(control, modified, region, primary);
  });

  await test('ImageBitmap 与离屏画布', async () => {
    check(typeof createImageBitmap === 'function', '浏览器没有 ImageBitmap');
    const image = await createImageBitmap(art);
    const pending = freeze(image, region, primary);
    image.close();
    await inspect(await pending, art, region, primary);
    await rejects(() => freeze(image, region, primary), '无法读取图片尺寸');
    if (typeof OffscreenCanvas === 'function') {
      const off = new OffscreenCanvas(art.width, art.height);
      off.getContext('2d').drawImage(art, 0, 0);
      await inspect(await freeze(off, region, primary), art, region, primary);
    }
  });
  await test('遮挡缺失、全部在裁切外及仅接触边缘', async () => {
    await rejects(() => freeze(art, null, []), '没有可见遮挡');
    await rejects(() => freeze(art, null, null), '遮挡框列表');
    await rejects(() => freeze(art, region, [box(0, 0, 1, 1)]), '没有可见遮挡');
    await rejects(() => freeze(art, region, [box(0, 1, 2, 4), box(12, 2, 1, 1)]), '没有可见遮挡');
    await rejects(() => freeze(art, null, [null]), '遮挡框无效');
    await rejects(() => freeze(art, null, new Array(1)), '遮挡框无效');
    await rejects(() => freeze(art, undefined, primary), '裁切框无效');
  });
  await test('拒绝小数、负数、非数、空矩形与任一轴越界', async () => {
    const invalid = [
      box(.5, 0, 1, 1), box(0, -.5, 1, 1), box(0, 0, 1.1, 1), box(0, 0, 1, .5),
      box(0, 0, 0, 1), box(0, 0, 1, 0), box(0, 0, -1, 1), box(-1, 0, 2, 2),
      box(0, -1, 1, 1), box(13, 0, 1, 1), box(0, 9, 1, 1), box(0, 0, 14, 1),
      box(0, 0, 1, 10), box(0, NaN, 1, 1), box(0, 0, Infinity, 1),
      box('1', 0, 1, 1), box(1, 0, 1, Number.MAX_SAFE_INTEGER + 1)
    ];
    for (const item of invalid) {
      await rejects(() => freeze(art, item, primary), '裁切框');
      await rejects(() => freeze(art, null, [primary[0], item]), '遮挡框');
    }
  });
  await test('拒绝色名、透明度、短格式、尾随字符与非字符串', async () => {
    for (const color of ['black', 'transparent', '', '#000', '#abc0', '#13283880', '#132838ff',
      'rgba(0,0,0,1)', '#0011gg', '#abc123 ', '#abc123\n', ' #abc123', '000000', null, 0, ['#132838']]) {
      // 特意把颜色有误的框放在裁切外，确认仍然校验。
      await rejects(() => freeze(art, region, [primary[0], box(0, 0, 1, 1, color)]), '六位十六进制');
    }
  });
  await test('原图尺寸限制与无效图片', async () => {
    await rejects(() => freeze({}, null, primary), '已解码');
    await rejects(() => freeze(null, null, primary), '已解码');
    await rejects(() => freeze(new Image(), null, primary), '无法读取图片尺寸');
    await rejects(() => freeze(canvas(0, 1), null, primary), '无法读取图片尺寸');
    for (const [w, h] of [[8193, 1], [1, 8193], [4000, 4001]]) {
      const big = canvas(w, h);
      await rejects(() => freeze(big, box(0, 0, 1, 1), [box(0, 0, 1, 1)]), '原图长边');
      big.width = big.height = 1;
    }
    const wide = pattern(8192, 1);
    const mask = [box(8191, 0, 1, 1)];
    await inspect(await freeze(wide, null, mask), wide, null, mask);
  });
  await test('跨分块遮挡与行边界', async () => {
    const large = pattern(1027, 519);
    const layers = [box(1, 100, 512, 412), box(222, 255, 90, 9, '#abcdef'), box(0, 518, 1027, 1, '#000000')];
    await inspect(await freeze(large, null, layers), large, null, layers);
  });
  await test('固定种子生成的 32 组重叠和裁切', async () => {
    let seed = 104729;
    const next = bound => {
      seed = (seed * 48271) % 2147483647;
      return seed % bound;
    };
    for (let test = 0; test < 32; test++) {
      const width = 2 + next(47), height = 2 + next(47);
      const image = pattern(width, height);
      function rect() {
        const x = next(width), y = next(height);
        const c = '#' + next(16777216).toString(16).padStart(6, '0');
        return box(x, y, next(width - x) + 1, next(height - y) + 1, c);
      }
      const crop = rect();
      const layers = [box(crop.x, crop.y, 1, 1), ...Array.from({ length: 12 }, rect)];
      await inspect(await freeze(image, crop, layers), image, crop, layers);
    }
  });
  await test('导出文件解码失败、尺寸或实色不符时阻止交付', async () => {
    const original = window.createImageBitmap;
    try {
      const masks = [box(0, 0, 1, 1, '#132838')];
      window.createImageBitmap = async () => { throw new Error('合成解码失败'); };
      await rejects(() => freeze(art, null, masks), '无法重新读取');
      window.createImageBitmap = () => original(canvas(1, 1));
      await rejects(() => freeze(art, null, masks), '回读尺寸');
      window.createImageBitmap = () => original(art);
      await rejects(() => freeze(art, null, masks), '遮挡颜色');
      window.createImageBitmap = () => original(canvas(13, 9));
      await rejects(() => freeze(art, null, masks), '透明像素');
      window.createImageBitmap = undefined;
      await inspect(await freeze(art, region, primary), art, region, primary);
    } finally {
      window.createImageBitmap = original;
    }
  });
  await test('浏览器缺少原生压缩时不给出未经核对的副本', async () => {
    const saved = window.CompressionStream;
    try {
      window.CompressionStream = undefined;
      await rejects(() => freeze(art, null, primary), '本机 PNG 压缩');
    } finally {
      window.CompressionStream = saved;
    }
  });
  if (new URLSearchParams(location.search).get('stress') === '1') {
    await test('1600 万像素上限与跨行重叠', async () => {
      const source = canvas(4000, 4000);
      const ctx = source.getContext('2d');
      ctx.fillStyle = '#289bca';
      ctx.fillRect(0, 0, 4000, 4000);
      const start = performance.now();
      const out = await freeze(source, null, [box(0, 0, 4000, 3999), box(1000, 0, 2000, 4000, '#ff5800')]);
      result.large = { timeMs: Math.round(performance.now() - start), bytes: out.blob.size, covered: out.maskedPixels };
      equal(out.width, 4000, '尺寸');
      equal(out.height, 4000, '尺寸');
      equal(out.visibleMasks, 2, '相交框数');
      equal(out.maskedPixels, 15998000, '上限输入的相交面积');
      equal(out.verified, true, '引擎回读结果');
      source.width = source.height = 1;
    });
  }

  result.passed = cases.filter(t => t.ok).length;
  result.status = result.passed === cases.length ? '通过' : '未通过';
  result.timeMs = Math.round(performance.now() - clock);
  panel.textContent = JSON.stringify(result, null, 2);
  panel.dataset.status = result.status;
  window.rasterResults = result;
})();
