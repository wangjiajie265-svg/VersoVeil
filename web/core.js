"use strict";
const Veil = (() => {
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  function paper(pixels) {
    const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
    for (let i = 0; i < pixels.length; i += 4) for (let c = 0; c < 3; c++) hist[c][pixels[i + c]]++;
    return hist.map((counts) => {
      let total = 0;
      for (let i = 0; i < 256; i++) if ((total += counts[i]) >= pixels.length * 0.24) return Math.max(i, 1);
      return 255;
    });
  }
  function darkness(rgba, bg) {
    const a = new Float32Array(rgba.length / 4);
    for (let i = 0; i < a.length; i++) {
      const j = i * 4;
      a[i] = clamp(
        1 - (0.24 * rgba[j]) / bg[0] - (0.63 * rgba[j + 1]) / bg[1] - (0.13 * rgba[j + 2]) / bg[2],
      );
    }
    return a;
  }
  function blur(src, w, h, r) {
    const temp = new Float32Array(src.length),
      out = new Float32Array(src.length);
    function pass(a, b, n, m, step, inc) {
      for (let j = 0; j < m; j++) {
        const start = j * inc;
        let value = 0;
        for (let k = -r; k <= r; k++) value += a[start + step * Math.max(k, 0)];
        for (let i = 0; i < n; i++) {
          b[start + i * step] = value / (2 * r + 1);
          value += a[start + step * Math.min(n - 1, i + r + 1)] - a[start + step * Math.max(0, i - r)];
        }
      }
    }
    pass(src, temp, w, h, 1, w);
    pass(temp, out, h, w, w, 1);
    return out;
  }
  function cast(back, w, h) {
    const a = darkness(back, paper(back));
    for (let i = 0; i < a.length; i++) a[i] = clamp((a[i] - 0.225) / 0.775);
    const r = Math.max(1, Math.round(Math.max(w, h) / 1050));
    return blur(blur(a, w, h, r), w, h, r);
  }
  function sample(a, w, h, x, y) {
    if (x < 0 || x >= w - 1 || y < 0 || y >= h - 1) return 0;
    const i = x | 0,
      j = y | 0,
      k = j * w + i,
      fx = x - i,
      fy = y - j;
    return (a[k] + (a[k + 1] - a[k]) * fx) * (1 - fy) + (a[k + w] + (a[k + w + 1] - a[k + w]) * fx) * fy;
  }
  function warp(a, w, h, { x, y, angle }) {
    const out = new Float32Array(w * h),
      r = (angle * Math.PI) / 180,
      cs = Math.cos(r),
      sn = Math.sin(r),
      cx = (w - 1) / 2,
      cy = (h - 1) / 2;
    for (let j = 0; j < h; j++) {
      let u = cs * (-cx - x) + sn * (j - cy - y) + cx,
        v = sn * (cx + x) + cs * (j - cy - y) + cy;
      for (let i = 0; i < w; i++, u += cs, v -= sn) out[j * w + i] = sample(a, w, h, u, v);
    }
    return out;
  }
  function targets(d) {
    const a = new Uint8Array(d.length);
    for (let i = 0; i < a.length; i++)
      a[i] = Math.round(255 * clamp(d[i] / 0.19) * clamp((0.4 - d[i]) / 0.18));
    return a;
  }
  // Back-ink anchors with a nearby clear control point. Keep a separate holdout set.
  function anchors(a, w, h) {
    let state = 1198759;
    const rng = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    const pairs = [],
      seen = new Set(),
      cx = (w - 1) / 2,
      cy = (h - 1) / 2;
    const edge = Math.max(6, Math.round(Math.min(w, h) * 0.07));
    for (let i = 0; i < 100000 && pairs.length < 1024; i++) {
      const x = Math.floor(rng() * (w - 2 * edge)) + edge,
        y = Math.floor(rng() * (h - 2 * edge)) + edge,
        k = y * w + x;
      if (a[k] < 0.21 || seen.has(k)) continue;
      for (let j = 0; j < 6; j++) {
        const angle = rng() * 2 * Math.PI,
          radius = 5 + rng() * 13;
        const u = Math.round(x + Math.cos(angle) * radius),
          v = Math.round(y + Math.sin(angle) * radius);
        if (u < edge || v < edge || u >= w - edge || v >= h - edge || a[v * w + u] > 0.024) continue;
        pairs.push([x - cx, y - cy, u - cx, v - cy]);
        seen.add(k);
        break;
      }
    }
    return pairs;
  }
  function scores(field, w, h, pairs, candidates) {
    const cx = (w - 1) / 2,
      cy = (h - 1) / 2;
    return candidates.map(({ x, y, angle }) => {
      let q = 0;
      const r = (angle * Math.PI) / 180,
        cs = Math.cos(r),
        sn = Math.sin(r);
      for (let i = 0; i < pairs.length; i++) {
        const p = pairs[i];
        q += sample(field, w, h, cs * p[0] - sn * p[1] + cx + x, sn * p[0] + cs * p[1] + cy + y);
        q -= sample(field, w, h, cs * p[2] - sn * p[3] + cx + x, sn * p[2] + cs * p[3] + cy + y);
      }
      return q / (pairs.length * 255);
    });
  }
  function grid(center, radius, step, angleSteps, da) {
    const result = [];
    for (let a = -angleSteps; a <= angleSteps; a++)
      for (let j = -radius; j <= radius; j++)
        for (let i = -radius; i <= radius; i++)
          result.push({ x: center.x + i * step, y: center.y + j * step, angle: center.angle + a * da });
    return result;
  }
  function align(front, back, w, h, gpu) {
    const pairs = anchors(cast(back, w, h), w, h);
    const origin = { x: 0, y: 0, angle: 0 };
    if (pairs.length < 96)
      return { ...origin, contrast: 0, confidence: false, engine: "—", points: pairs.length };
    const field = targets(darkness(front, paper(front)));
    const split = Math.floor(pairs.length * 0.73);
    const train = pairs.slice(0, Math.min(512, split)),
      test = pairs.slice(split);
    const coarse = grid(origin, 18, 1.5, 4, 0.5);
    let sc,
      engine = "CPU";
    if (gpu)
      try {
        sc = gpu(field, w, h, train, coarse);
        engine = "WebGL2";
      } catch {
        sc = null;
      }
    sc ??= scores(field, w, h, train, coarse);
    const top = (values) => values.reduce((k, v, j) => (values[k] >= v ? k : j), 0);
    const index = top(sc),
      rough = coarse[index];
    const fine = grid(rough, 4, 0.5, 5, 0.1);
    const detail = scores(field, w, h, train, fine),
      best = fine[top(detail)];
    const last = grid(best, 2, 0.125, 2, 0.035);
    const final = scores(field, w, h, train, last),
      peak = top(final),
      position = last[peak];
    const contrast = scores(field, w, h, test, [position])[0];
    let alternative = 0;
    coarse.forEach(({ x, y, angle }, i) => {
      if (Math.hypot(x - position.x, y - position.y, (angle - position.angle) * 4) > 5)
        alternative = Math.max(alternative, sc[i]);
    });
    const margin = final[peak] - alternative;
    return {
      ...position,
      contrast,
      margin,
      confidence: contrast > 0.064 && margin > 0.026,
      points: pairs.length,
      engine,
    };
  }
  // Minimize a robust photometric residual over front pixels. Estimate a small
  // transform correction and nuisance gain jointly. Dark annotations get low weight.
  function polish(d, pattern, w, h, pose) {
    const subset = [],
      cx = (w - 1) / 2,
      cy = (h - 1) / 2;
    const start = warp(pattern, w, h, pose);
    const initial = estimate(d, start);
    if (initial < 0.045) return pose;
    const stride = Math.max(1, Math.floor(d.length / 160000));
    for (let k = 0; k < d.length; k += stride) if (start[k] > 0.05 && d[k] < 0.35) subset.push(k);
    if (subset.length < 120) return pose;
    let { x, y, angle } = pose,
      gain = initial;
    for (let step = 0; step < 6; step++) {
      const normal = Array.from({ length: 4 }, () => [0, 0, 0, 0, 0]);
      const cs = Math.cos((angle * Math.PI) / 180),
        sn = Math.sin((angle * Math.PI) / 180);
      for (const k of subset) {
        const dx = (k % w) - cx - x,
          dy = Math.floor(k / w) - cy - y;
        const u = cs * dx + sn * dy + cx,
          v = -sn * dx + cs * dy + cy;
        const val = sample(pattern, w, h, u, v);
        const gx = (gain * (sample(pattern, w, h, u + 0.35, v) - sample(pattern, w, h, u - 0.35, v))) / 0.7;
        const gy = (gain * (sample(pattern, w, h, u, v + 0.35) - sample(pattern, w, h, u, v - 0.35))) / 0.7;
        const residual = d[k] - gain * val;
        const weight = 1 / (1 + (residual / (step < 2 ? 0.048 : 0.018)) ** 2);
        const jac = [
          -cs * gx + sn * gy,
          -sn * gx - cs * gy,
          ((gx * (v - cy) - gy * (u - cx)) * Math.PI) / 180,
          val,
          residual,
        ];
        for (let m = 0; m < 4; m++) for (let j = 0; j < 5; j++) normal[m][j] += weight * jac[m] * jac[j];
      }
      for (let i = 0; i < 4; i++) normal[i][i] += 0.005;
      for (let i = 0; i < 4; i++) {
        const row = normal[i],
          pivot = row[i];
        for (let j = i; j < 5; j++) row[j] /= pivot;
        for (let r = 0; r < 4; r++)
          if (r !== i) {
            const f = normal[r][i];
            for (let j = i; j < 5; j++) normal[r][j] -= row[j] * f;
          }
      }
      x += clamp(normal[0][4], -0.45, 0.45);
      y += clamp(normal[1][4], -0.45, 0.45);
      angle += clamp(normal[2][4], -0.05, 0.05);
      gain = clamp(gain + normal[3][4], 0.01, 0.48);
    }
    if (Math.hypot(x - pose.x, y - pose.y) > 1.3 || Math.abs(angle - pose.angle) > 0.16) return pose;
    return { ...pose, x, y, angle };
  }
  function refine(d, pattern, w, h, pose) {
    const pairs = anchors(pattern, w, h);
    if (pairs.length < 96) return pose;
    const options = grid(pose, 4, 0.25, 3, 0.025);
    const values = scores(targets(d), w, h, pairs, options);
    const index = values.reduce((a, x, i) => (values[a] >= x ? a : i), 0);
    return polish(d, pattern, w, h, { ...pose, ...options[index] });
  }
  function estimate(d, aligned) {
    const ratios = [];
    for (let k = 0; k < d.length; k++) {
      const c = aligned[k];
      if (c > 0.18 && d[k] < 0.35) ratios.push(d[k] / c);
    }
    if (ratios.length < 32) return 0;
    ratios.sort((a, b) => a - b);
    return clamp(ratios[Math.floor(ratios.length * 0.32)], 0, 0.48);
  }
  function restore(front, bg, aligned, amount, mask, heat = false) {
    const out = new Uint8ClampedArray(front.length);
    for (let i = 0; i < aligned.length; i++) {
      const j = i * 4;
      const r = front[j] / bg[0],
        g = front[j + 1] / bg[1],
        b = front[j + 2] / bg[2];
      const saturation = Math.max(r, g, b) - Math.min(r, g, b);
      const lum = 0.24 * r + 0.63 * g + 0.13 * b;
      const protect = clamp((lum - 0.24) / 0.18) * (1 - 0.17 * clamp((saturation - 0.08) / 0.23));
      const amountHere = clamp(amount * aligned[i], 0, 0.48) * protect * (mask ? 1 - mask[j + 3] / 255 : 1);
      const factor = 1 / (1 - amountHere);
      for (let c = 0; c < 3; c++) {
        const v = front[j + c];
        const inc = Math.max(0, Math.min(bg[c], v * factor) - v);
        out[j + c] = heat ? (c === 0 ? 26 + inc * 4 : c === 1 ? 28 + inc * 1.7 : 49 + inc * 2.7) : v + inc;
      }
      out[j + 3] = 255;
    }
    return out;
  }
  return {
    clamp,
    paper,
    darkness,
    blur,
    cast,
    sample,
    warp,
    targets,
    anchors,
    scores,
    grid,
    align,
    refine,
    estimate,
    restore,
  };
})();
if (typeof module !== "undefined") module.exports = Veil;
