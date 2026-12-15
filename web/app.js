"use strict";
const $ = (id) => document.getElementById(id);
let data = {},
  gpu = null,
  mode = "split",
  brush = false,
  strokes = [],
  drag = null,
  mask,
  result,
  working = false;
let sequence = 0;
const revisions = { front: 0, back: 0 };
try {
  gpu = createMatcher();
} catch {}
function notice(msg, warn = false) {
  $("status").textContent = msg;
  $("status").classList.toggle("warn", warn);
}
function info() {
  const { w, h } = data;
  $("size").textContent = w ? `${w} × ${h} px${data.shrunk ? " · 已缩小" : ""}` : "";
  for (const key of ["front", "back"]) $("" + key + "Name").textContent = data[key + "Name"] || "选择图像";
  $("align").disabled = !data.front || !data.back || working;
  $("download").disabled = !result || working;
  for (const id of ["brush", "gain", "reset", "manual", "x", "y", "angle"])
    $(id).disabled = !result || working;
  $("undo").disabled = !result || !strokes.length || working;
  $("percent").textContent = $("gain").value + "%";
  $("autoGain").textContent = result ? `估计强度 ${data.auto}%` : "等待两面图像";
  $("brush").setAttribute("aria-pressed", brush);
  $("viewer").classList.toggle("painting", brush);
}
function setMode(value) {
  mode = value;
  document
    .querySelectorAll("[data-mode]")
    .forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === mode));
  if (mode !== "result") brush = false;
  info();
  draw();
}
function draw() {
  const canvas = $("screen"),
    g = ctx(canvas),
    { w, h } = data;
  const split = mode === "split" && !!result;
  const ratio = Number($("split").value) / 100;
  for (const id of ["handle", "before", "after", "split"]) $(id).hidden = !split;
  $("handle").style.left = ratio * 100 + "%";
  $("action").textContent = brush
    ? "拖动保护笔，蓝色为保护范围"
    : split
      ? "在图上左右拖动，核对细节"
      : mode === "heat"
        ? "越亮表示提亮越多"
        : mode === "cast"
          ? "蓝紫色为背面深色笔迹的预计投影"
          : "导出将只保存处理后的正面";
  if (!w) {
    g.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  g.drawImage(data.front, 0, 0);
  if (!result) return;
  if (split) {
    const x = Math.round(w * ratio);
    if (x < w) g.drawImage(result, x, 0, w - x, h, x, 0, w - x, h);
  } else if (mode === "result") {
    g.drawImage(result, 0, 0);
    if (brush) {
      g.globalAlpha = 0.48;
      g.drawImage(mask, 0, 0);
      g.globalAlpha = 1;
    }
  } else if (mode === "heat") {
    data.heat ??= fromPixels(
      Veil.restore(data.raw, data.bg, data.aligned, data.gain, data.protect, true),
      w,
      h,
    );
    g.drawImage(data.heat, 0, 0);
  } else {
    if (!data.overlay) {
      const rgba = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) rgba.set([83, 43, 217, 240 * data.aligned[i]], i * 4);
      data.overlay = fromPixels(rgba, w, h);
    }
    g.drawImage(data.overlay, 0, 0);
  }
}
function apply() {
  if (!data.aligned) return;
  data.heat = null;
  data.gain = Number($("gain").value) / 100;
  result = fromPixels(
    Veil.restore(data.raw, data.bg, data.aligned, data.gain, data.protect),
    data.w,
    data.h,
  );
  info();
  draw();
}
function transform(pose, reliable, manual = false) {
  const { w, h, pattern, dark } = data;
  data.pose = pose;
  data.overlay = null;
  for (const key of ["x", "y", "angle"]) $(key).value = Number(pose[key].toFixed(3));
  data.aligned = Veil.warp(pattern, w, h, pose);
  data.auto = reliable ? Math.round(100 * Veil.estimate(dark, data.aligned)) : 0;
  $("gain").value = data.auto;
  if (manual) notice("已采用手动位置。请核对投影后调整强度。", true);
  else if (!reliable) notice("匹配不足，未提亮。请检查翻转方向或手动对齐。", true);
  else notice(`${pose.engine} 已对齐　·　${pose.points} 对采样点　·　${pose.angle.toFixed(2)}°`);
  apply();
}
function resetMask() {
  strokes = [];
  drag = null;
  brush = false;
  if (data.w) mask = canvas2d(data.w, data.h);
  data.protect = null;
}
async function align() {
  const id = ++sequence;
  working = false;
  result = null;
  data.aligned = null;
  $("gain").value = 0;
  setMode("split");
  if (!data.front || !data.back) {
    notice(`请再选择${data.front ? "背面" : "正面"}图像。`);
    return;
  }
  const { front, back, w, h } = data;
  if (Math.abs(back.width / back.height / (w / h) - 1) > 0.035) {
    notice("两面长宽比相差超过 3.5%，请先统一裁切。", true);
    return;
  }
  working = true;
  info();
  notice("正在比对背面墨迹与正面浅影…");
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (sequence !== id) return;
  try {
    const scale = Math.min(1, 744 / Math.max(w, h)),
      nw = Math.round(w * scale),
      nh = Math.round(h * scale);
    const flip = $("flip").value;
    const pose = Veil.align(pixels(scaled(front, nw, nh)), pixels(scaled(back, nw, nh, flip)), nw, nh, gpu);
    pose.x /= scale;
    pose.y /= scale;
    data.raw = pixels(front);
    data.bg = Veil.paper(data.raw);
    data.dark = Veil.darkness(data.raw, data.bg);
    data.pattern = Veil.cast(pixels(scaled(back, w, h, flip)), w, h);
    const final = pose.confidence ? Veil.refine(data.dark, data.pattern, w, h, pose) : pose;
    transform(final, pose.confidence);
  } catch (e) {
    notice("对齐失败，请换用尺寸较小的平整扫描件。", true);
    console.error(e);
  } finally {
    working = false;
    info();
  }
}
function stamp(g, stroke, index) {
  const [x, y] = stroke.points[index];
  const [u, v] = stroke.points[Math.max(0, index - 1)];
  g.fillStyle = g.strokeStyle = "#2563ff";
  g.lineWidth = stroke.width;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(u, v);
  g.lineTo(x, y);
  g.stroke();
  if (!index) {
    g.beginPath();
    g.arc(x, y, stroke.width / 2, 0, Math.PI * 2);
    g.fill();
  }
}
function commitMask() {
  data.protect = strokes.length ? pixels(mask) : null;
  apply();
}
function track(e) {
  const r = $("screen").getBoundingClientRect();
  const x = Veil.clamp((e.clientX - r.left) / r.width),
    y = Veil.clamp((e.clientY - r.top) / r.height);
  if (brush) {
    const stroke = strokes.at(-1);
    stroke.points.push([x * data.w, y * data.h]);
    stamp(ctx(mask), stroke, stroke.points.length - 1);
  } else $("split").value = Math.round(100 * x);
  draw();
}
const screenEl = $("screen");
screenEl.onpointerdown = (e) => {
  if (!result || working || drag !== null || (!brush && mode !== "split")) return;
  screenEl.setPointerCapture(e.pointerId);
  drag = e.pointerId;
  if (brush) {
    if (strokes.length >= 128) {
      drag = null;
      notice("保护笔已达 128 笔，可撤销后继续。", true);
      return;
    }
    strokes.push({ points: [], width: (Math.min(data.w, data.h) * Number($("radius").value)) / 100 });
  }
  track(e);
};
screenEl.onpointermove = (e) => {
  if (drag === e.pointerId) track(e);
};
screenEl.onpointerup =
  screenEl.onpointercancel =
  screenEl.onlostpointercapture =
    (e) => {
      if (e.pointerId !== drag) return;
      drag = null;
      if (brush) commitMask();
    };
$("undo").onclick = () => {
  strokes.pop();
  const g = ctx(mask);
  g.clearRect(0, 0, data.w, data.h);
  for (const stroke of strokes) stroke.points.forEach((_, i) => stamp(g, stroke, i));
  commitMask();
};
$("brush").onclick = () => {
  brush = !brush;
  setMode("result");
};
$("radius").oninput = () => ($("width").textContent = $("radius").value + "%");
document.querySelectorAll("[data-mode]").forEach((btn) => (btn.onclick = () => setMode(btn.dataset.mode)));
$("split").oninput = draw;
$("gain").oninput = apply;
$("reset").onclick = () => {
  $("gain").value = data.auto;
  apply();
};
$("align").onclick = $("flip").onchange = align;
$("manual").onclick = () => {
  const p = {};
  for (const key of ["x", "y", "angle"]) {
    p[key] = $(key).valueAsNumber;
    if (!Number.isFinite(p[key]) || Math.abs(p[key]) > (key === "angle" ? 10 : 500)) {
      notice("手动偏移限制为 ±500 像素，角度为 ±10°。", true);
      return;
    }
  }
  transform(p, true, true);
};
function demo() {
  revisions.front++;
  revisions.back++;
  data = { ...example(), isDemo: true, frontName: "银杏观察页", backName: "植物索引页" };
  data.w = data.front.width;
  data.h = data.front.height;
  resetMask();
  $("flip").value = "x";
  $("split").value = 45;
  align();
}
$("demo").onclick = demo;
for (const key of ["front", "back"]) {
  $(key).onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const revision = ++revisions[key];
    try {
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 24000000)
        throw Error("请使用 24 MB 以内的 PNG、JPEG 或 WebP。");
      const img = await createImageBitmap(file);
      try {
        if (revision !== revisions[key]) return;
        const { width: w, height: h } = img;
        if (w * h > 32e6 || Math.min(w, h) < 96 || Math.max(w / h, h / w) > 5)
          throw Error("请选择 3200 万像素以内、短边至少 96 像素的页面图像。");
        const scale = Math.min(1, 3200 / Math.max(w, h), Math.sqrt(5e6 / (w * h)));
        const image = scaled(img, Math.floor(w * scale), Math.floor(h * scale));
        if (data.isDemo) {
          data = {};
          resetMask();
        }
        data[key] = image;
        data[key + "Name"] = file.name;
        if (key === "front") {
          data.w = image.width;
          data.h = image.height;
          data.shrunk = scale < 1;
          resetMask();
        }
        await align();
      } finally {
        img.close();
      }
    } catch (ex) {
      if (revision !== revisions[key]) return;
      notice(ex.name === "Error" ? ex.message : "无法读取此图像，请检查格式。", true);
    }
  };
}
$("download").onclick = () => {
  if (!result || working) return;
  result.toBlob((blob) => {
    if (!blob) {
      notice("导出失败，请检查浏览器可用内存。", true);
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "VersoVeil.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  }, "image/png");
};
$("help").onclick = () => $("guide").showModal();
$("close").onclick = () => $("guide").close();
demo();
