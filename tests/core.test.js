"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("../web/core");
function sheet(w, h, seed) {
  const back = new Uint8ClampedArray(w * h * 4).fill(255);
  const rand = (n) => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 8) % n;
  for (let i = 0; i < 150; i++) {
    const x = rand(w - 40) + 10,
      y = rand(h - 40) + 10,
      len = rand(15) + 4;
    for (let j = 0; j < 4; j++)
      for (let t = 0; t < len; t++) {
        const offset = ((y + j) * w + x + t) * 4;
        back.fill(20, offset, offset + 3);
      }
  }
  return back;
}
test("Find an off-grid rotation and offset with unrelated front ink and noise", () => {
  const w = 390,
    h = 290,
    back = sheet(w, h, 77),
    target = sheet(w, h, 59);
  const pose = { x: -7.28, y: 5.5, angle: -1.12 };
  const pattern = V.cast(back, w, h),
    shadow = V.warp(pattern, w, h, pose);
  const input = target.map((v, k) =>
    k % 4 === 3 ? v : v * (1 - 0.27 * shadow[Math.floor(k / 4)]) - (k % 3),
  );
  const rough = V.align(input, back, w, h);
  assert.ok(rough.confidence);
  const d = V.darkness(input, V.paper(input));
  const final = V.refine(d, pattern, w, h, rough);
  assert.ok(Math.hypot(final.x - pose.x, final.y - pose.y) < 0.15);
  assert.ok(Math.abs(final.angle - pose.angle) < 0.1);
  const corrected = V.warp(pattern, w, h, final),
    gain = V.estimate(d, corrected);
  assert.ok(Math.abs(gain - 0.27) < 0.03);
  const output = V.restore(input, V.paper(input), corrected, gain);
  const mae = (a) => a.reduce((s, v, k) => s + Math.abs(v - target[k]), 0) / a.length;
  assert.ok(mae(output) < mae(input) * 0.55);
});
test("blank and unrelated pages are low confidence", () => {
  const w = 300,
    h = 260,
    a = sheet(w, h, 123);
  const white = new Uint8ClampedArray(a.length).fill(255);
  assert.equal(V.align(a, white, w, h).confidence, false);
  const other = sheet(w, h, 45);
  assert.equal(V.align(a, other, w, h).confidence, false);
  assert.equal(V.align(white, a, w, h).confidence, false);
});
test("fully painted pixels, black type and no projection remain unchanged", () => {
  const front = Uint8ClampedArray.from([
    112, 115, 132, 255, 25, 23, 22, 255, 142, 141, 160, 255, 230, 211, 200, 255,
  ]);
  const mask = new Uint8ClampedArray(16);
  mask[3] = 255;
  const result = V.restore(front, [248, 241, 231], [0.7, 0.9, 0, 0.21], 0.3, mask);
  assert.deepEqual(result.slice(0, 12), front.slice(0, 12));
  assert.ok(result[12] > 230 && result[12] <= 248);
  assert.deepEqual(V.restore(front, [240, 240, 240], [1, 1, 1, 1], 0), front);
});
test("bilinear interpolation and zero border", () => {
  const patch = [0, 1, 2, 3];
  assert.equal(V.sample(patch, 2, 2, 0.5, 0.5), 1.5);
  assert.equal(V.sample(patch, 2, 2, -1, 0.5), 0);
});
