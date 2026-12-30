'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const G = require('../src/geometry.js');

const rect = (x, y, w, h) => ({ x, y, w, h });
const pt = (x, y) => ({ x, y });
const image = Object.freeze({ width: 12, height: 10 });
const original = Object.freeze(rect(3, 2, 6, 5));
const ticket = Object.freeze({ width: 1440, height: 940 });

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' ≉ ' + expected);
}

// 每组独立使用固定种子，失败时可以只跑这一组。
function random(seed) {
  return limit => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor(seed / 4294967296 * limit);
  };
}

// 逐格点亮小图中的像素，不调用生产模块的交集、包含或面积函数。
function raster(crop, boxes) {
  const pixels = new Uint8Array(crop.w * crop.h);
  let count = 0;
  for (const box of boxes) {
    let hit = false;
    for (let y = box.y; y < box.y + box.h; y++) {
      for (let x = box.x; x < box.x + box.w; x++) {
        const col = x - crop.x, row = y - crop.y;
        if (col < 0 || col >= crop.w || row < 0 || row >= crop.h) continue;
        hit = true;
        pixels[row * crop.w + col] = 1;
      }
    }
    if (hit) count++;
  }
  return { count, area: pixels.reduce((a, b) => a + b, 0) };
}

describe('像素坐标与裁切', () => {
  test('无模块环境与命令行导出相同的只读接口', () => {
    const filename = require.resolve('../src/geometry.js');
    const context = {};
    runInNewContext(readFileSync(filename, 'utf8'), context, { filename });
    const plain = context.OpaqueGeometry;
    assert.deepEqual(Object.keys(plain).sort(), Object.keys(G).sort());
    assert.ok(Object.isFrozen(plain) && Object.isFrozen(G));
    assert.equal(plain.visible(plain.full(image), [original]).area, 30);
  });

  test('全图、单个像素和右下角均合法，框外与非整数无效', () => {
    assert.deepEqual(G.full(image), rect(0, 0, 12, 10));
    assert.ok(G.valid(G.full(image), image));
    assert.ok(G.valid(rect(11, 9, 1, 1), image));
    for (const invalid of [
      null, {}, rect(0, 0, 0, 1), rect(0, 0, 1, -1), rect(-1, 0, 1, 1),
      rect(0, -1, 1, 1), rect(11, 9, 2, 1), rect(11, 9, 1, 2),
      rect('2', 1, 1, 1), rect(0.5, 1, 2, 1), rect(0, 0, 1, 1.5),
      rect(0, 0, Infinity, 1), rect(0, NaN, 2, 3)
    ]) assert.equal(G.valid(invalid, image), false);
  });

  test('框左上包含、右下排除，相邻两个框不会共用一列像素', () => {
    const right = rect(9, 2, 2, 5);
    assert.ok(G.contains(original, pt(3, 2)));
    assert.ok(G.contains(original, pt(8.99, 6.99)));
    assert.ok(!G.contains(original, pt(9, 2)));
    assert.ok(!G.contains(original, pt(3, 7)));
    assert.ok(!G.contains(original, pt(2.99, 2)));
    assert.ok(G.contains(right, pt(9, 2)));
    assert.equal(G.intersect(original, right), null);
    assert.equal(G.intersect(original, rect(3, 7, 2, 1)), null);
    assert.equal(G.intersect(original, rect(9, 7, 1, 1)), null);
    assert.deepEqual(G.intersect(original, rect(8, 6, 2, 2)), rect(8, 6, 1, 1));
  });

  test('框相等只看位置与大小，颜色和列表标识不影响几何判断', () => {
    assert.ok(G.equal(original, { ...original, id: 4, color: '#152831' }));
    assert.ok(G.equal(null, null));
    assert.ok(!G.equal(original, null));
    for (const key of ['x', 'y', 'w', 'h']) {
      assert.ok(!G.equal(original, { ...original, [key]: original[key] + 1 }));
    }
  });

  test('重复框与完全覆盖的框分别计数，交叠区域只算一次', () => {
    const crop = rect(2, 1, 7, 6);
    const a = rect(1, 0, 6, 6), b = rect(5, 2, 9, 9);
    const boxes = [a, b, a, rect(2, 1, 1, 1), rect(9, 1, 2, 3)];
    assert.deepEqual(G.visible(crop, []), { count: 0, area: 0 });
    assert.deepEqual(G.visible(crop, boxes), { count: 4, area: 37 });
    assert.deepEqual(G.visible(crop, [G.full(image), ...boxes]), { count: 5, area: 42 });
  });

  test('固定种子小图与独立逐像素栅格一致，改变层序不改变遮挡总面积', () => {
    const r = random(0x0fac3e);
    for (let i = 0; i < 512; i++) {
      const crop = rect(r(12), r(12), r(17) + 1, r(17) + 1);
      const boxes = Array.from({ length: r(18) }, () => rect(r(31), r(31), r(18) + 1, r(18) + 1));
      const expected = raster(crop, boxes);
      assert.deepEqual(G.visible(crop, boxes), expected, '原顺序 ' + i);
      assert.deepEqual(G.visible(crop, [...boxes].reverse()), expected, '逆顺序 ' + i);
      for (const box of boxes) {
        const hit = G.intersect(crop, box);
        assert.deepEqual(hit, G.intersect(box, crop));
        assert.equal(hit ? hit.w * hit.h : 0, raster(crop, [box]).area);
      }
    }
  });

  test('大图边界及示例中两个矩形的面积均为精确整数', () => {
    const full = rect(0, 0, 4000, 4000);
    assert.deepEqual(G.visible(full, [full, rect(3999, 3999, 1, 1)]), { count: 2, area: 16_000_000 });
    const boxes = [rect(512, 810, 198, 74), rect(873, 810, 477, 74)];
    assert.deepEqual(G.visible(G.full(ticket), boxes), { count: 2, area: 49_950 });
  });
});

describe('拖动、边角调整与平移', () => {
  test('四个拖动方向均向外取整，整像素端点不多取一行', () => {
    for (const [left, right] of [[1.2, 7], [7, 1.2]]) {
      for (const [top, bottom] of [[2, 8.1], [8.1, 2]]) {
        assert.deepEqual(G.bounds(image, pt(left, top), pt(right, bottom)), rect(1, 2, 6, 7));
      }
    }
    assert.deepEqual(G.bounds(image, pt(1, 2), pt(7, 8)), rect(1, 2, 6, 6));
    assert.deepEqual(G.bounds(image, pt(1.999999, 2), pt(7.000001, 8)), rect(1, 2, 7, 6));
  });

  test('跨出四边、单点和单像素画布都返回有界非空矩形', () => {
    assert.deepEqual(G.bounds(image, pt(-2, 2), pt(20, 8)), rect(0, 2, 12, 6));
    assert.deepEqual(G.bounds(image, pt(12, 10), pt(12, 10)), rect(11, 9, 1, 1));
    assert.deepEqual(G.bounds(image, pt(2, 4), pt(2, 4)), rect(2, 4, 1, 1));
    const one = { width: 1, height: 1 };
    assert.deepEqual(G.bounds(one, pt(-99, -1), pt(99, 3)), rect(0, 0, 1, 1));
  });

  test('八向调整只移动指定的边，保留原框和填充属性', () => {
    const shape = Object.freeze({ ...original, color: '#006957', id: 9 });
    const expected = {
      n: rect(3, 1, 6, 6), ne: rect(3, 1, 8, 6), e: rect(3, 2, 8, 5), se: rect(3, 2, 8, 4),
      s: rect(3, 2, 6, 4), sw: rect(5, 2, 4, 4), w: rect(5, 2, 4, 5), nw: rect(5, 1, 4, 6)
    };
    for (const [side, box] of Object.entries(expected)) {
      assert.deepEqual(G.resize(image, shape, side, 2, -1), { ...shape, ...box }, side);
    }
  });

  test('越过对边保留一像素，向图外拖动只扩到原图边缘', () => {
    assert.deepEqual(G.resize(image, original, 'nw', 99, 99), rect(8, 6, 1, 1));
    assert.deepEqual(G.resize(image, original, 'se', -99, -99), rect(3, 2, 1, 1));
    assert.deepEqual(G.resize(image, original, 'ne', 99, -99), rect(3, 0, 9, 7));
    assert.deepEqual(G.resize(image, original, 'sw', -99, 99), rect(0, 2, 9, 8));
    for (const [side] of G.handles(original)) {
      for (const dx of [-9999, -.6, 0, .6, 9999]) for (const dy of [-9999, -.6, 0, .6, 9999]) {
        const box = G.resize(image, original, side, dx, dy);
        assert.ok(G.valid(box, image), side);
        if (!side.includes('w')) assert.equal(box.x, 3);
        if (!side.includes('n')) assert.equal(box.y, 2);
        if (!side.includes('e')) assert.equal(box.x + box.w, 9);
        if (!side.includes('s')) assert.equal(box.y + box.h, 7);
      }
    }
  });

  test('手柄在四角及四边中点，小框中心仍可拖动', () => {
    const box = rect(20, 10, 80, 40);
    const handles = G.handles(box);
    assert.equal(handles.length, 8);
    assert.deepEqual(Object.fromEntries(handles.map(([name, x, y]) => [name, [x, y]])), {
      nw:[20,10], n:[60,10], ne:[100,10], e:[100,30], se:[100,50], s:[60,50], sw:[20,50], w:[20,30]
    });
    for (const [side, x, y] of handles) assert.equal(G.handleAt(box, pt(x, y)), side);
    assert.equal(G.handleAt(box, pt(60, 2)), 'n');
    assert.equal(G.handleAt(box, pt(60, 1)), '');
    assert.equal(G.handleAt(rect(4, 4, 2, 2), pt(5, 5)), '');
    assert.equal(G.handleAt(rect(4, 4, 2, 2), pt(3, 3)), 'nw');
    assert.equal(G.handleAt(null, pt(0, 0)), '');
  });

  test('平移按整数取近，框的尺寸与颜色不变', () => {
    const shape = Object.freeze({ ...original, color: '#FFFFFF' });
    assert.deepEqual(G.translate(image, shape, -100, 100), { ...shape, x: 0, y: 5 });
    assert.deepEqual(G.translate(image, shape, 100, -100), { ...shape, x: 6, y: 0 });
    assert.deepEqual(G.translate(image, shape, 1.49, -1.51), { ...shape, x: 4, y: 0 });
    assert.deepEqual(G.translate(image, G.full(image), -1, 1), G.full(image));
  });
});

describe('画布与原图坐标转换', () => {
  test('横图、竖图和小图居中适应窗口，缩放比例有上下界', () => {
    for (const size of [ticket, { width: 940, height: 1440 }, image]) {
      const view = { w: 705, h: 493 };
      const pose = G.fit(view, size);
      const drawn = G.toView(pose, G.full(size));
      near(drawn.x * 2 + drawn.w, view.w);
      near(drawn.y * 2 + drawn.h, view.h);
      assert.ok(drawn.x >= 26 - 1e-9 && drawn.y >= 26 - 1e-9);
      assert.ok(pose.scale <= 4 && pose.scale > 0);
      if (pose.scale < 4) near(Math.min(drawn.x, drawn.y), 26);
    }
    assert.equal(G.extent({ w: 640, h: 480 }, image, 16), 4);
    assert.ok(G.extent({ w: 0, h: 0 }, ticket, 16) > 0);
  });

  test('整数屏幕拖点反算恰落在原图边缘，不能多取左边一列', () => {
    // 23 / (276 / 1440) 在浮点运算下比 120 小一丁点。
    const pose = G.fit({ w: 328, h: 280 }, ticket);
    const a = G.toImage(pose, pt(49, 100)), b = G.toImage(pose, pt(72, 120));
    assert.equal(a.x, 120);
    assert.equal(b.x, 240);
    assert.ok(!G.contains(rect(0, 0, 120, 940), a));
    assert.deepEqual(G.bounds(ticket, a, b), rect(120, 261, 120, 105));
    // 离开边缘百万分之一原图像素，不能把真实的分数部分也抹去。
    const justOutside = G.toImage(pose, pt(49 - pose.scale * 1e-6, 100));
    assert.ok(justOutside.x < 120);
    assert.equal(G.bounds(ticket, justOutside, b).x, 119);
  });

  test('适应不同宽度后再取回原图矩形，四条整数边缘完全一致', () => {
    const r = random(0xb01d);
    const views = [{ w: 970, h: 675 }, { w: 320, h: 223 }, { w: 390, h: 300 }, { w: 1440, h: 900 }];
    for (const view of views) {
      const pose = G.fit(view, ticket);
      for (const item of [rect(873, 810, 477, 74), rect(100, 100, 40, 20), G.full(ticket),
        ...Array.from({ length: 128 }, () => rect(r(1300), r(800), 1 + r(140), 1 + r(140)))]) {
        const drawn = G.toView(pose, item);
        const lo = G.toImage(pose, drawn);
        const hi = G.toImage(pose, pt(drawn.x + drawn.w, drawn.y + drawn.h));
        assert.deepEqual(G.bounds(ticket, lo, hi), item);
      }
    }
  });

  test('变换与逆变换在平移、缩小和大倍率放大时均保留分数精度', () => {
    const r = random(0x3b27);
    for (const scale of [.001, .03125, .11472, .93, 1, 1.9, 4, 16]) {
      for (let i = 0; i < 64; i++) {
        const pose = { scale, x: (r(2048) - 1024) / 3, y: (r(2048) - 1024) / 7 };
        const box = rect(r(2600) / 3, r(2600) / 5, 1 + r(120), 1 + r(120));
        const drawn = G.toView(pose, box);
        const corner = G.toImage(pose, pt(drawn.x + drawn.w, drawn.y + drawn.h));
        near(corner.x, box.x + box.w);
        near(corner.y, box.y + box.h);
        near(G.toImage(pose, drawn).x, box.x);
        near(G.toImage(pose, drawn).y, box.y);
      }
    }
  });

  test('缩放以指针为锚，极限缩放不翻转画面', () => {
    const view = { w: 720, h: 480 }, start = G.fit(view, ticket), pivot = pt(206, 133);
    const before = G.toImage(start, pivot);
    const zoomed = G.zoom(view, ticket, start, pivot, 2.5);
    const after = G.toImage(zoomed, pivot);
    near(after.x, before.x);
    near(after.y, before.y);
    const restored = G.zoom(view, ticket, zoomed, pivot, start.scale);
    near(restored.x, start.x);
    near(restored.y, start.y);
    assert.equal(G.zoom(view, ticket, start, pivot, 1000).scale, 16);
    assert.ok(G.zoom(view, ticket, start, pivot, -1).scale > 0);
  });

  test('过度平移也要留住图像，定位小框时缩放比例不变', () => {
    const view = { w: 680, h: 502 }, size = rect(0, 0, view.w, view.h);
    for (const scale of [.01, .25, 1, 16]) {
      for (const x of [-1e6, 1e6]) for (const y of [-1e6, 1e6]) {
        const pose = G.constrain(view, ticket, { scale, x, y });
        const stillVisible = G.intersect(size, G.toView(pose, G.full(ticket)));
        assert.ok(stillVisible);
        assert.ok(stillVisible.w + 1e-8 >= Math.min(82, ticket.width * scale / 2));
        assert.ok(stillVisible.h + 1e-8 >= Math.min(82, ticket.height * scale / 2));
        assert.deepEqual(G.constrain(view, ticket, pose), pose);
        const box = rect(512, 810, 198, 74);
        const centered = G.center(view, ticket, pose, box);
        assert.equal(centered.scale, scale);
        const shown = G.toView(centered, box);
        near(shown.x + shown.w / 2, view.w / 2);
        near(shown.y + shown.h / 2, view.h / 2);
      }
    }
  });
});
