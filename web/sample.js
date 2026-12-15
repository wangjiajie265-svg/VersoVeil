"use strict";
function canvas2d(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
const ctx = (c) => c.getContext("2d", { willReadFrequently: true });
const pixels = (c) => ctx(c).getImageData(0, 0, c.width, c.height).data;
function fromPixels(data, w, h) {
  const c = canvas2d(w, h);
  ctx(c).putImageData(new ImageData(data, w, h), 0, 0);
  return c;
}
function scaled(img, w, h, mirror = "none") {
  const c = canvas2d(w, h),
    g = ctx(c);
  g.fillStyle = "white";
  g.fillRect(0, 0, w, h);
  if (mirror === "x") {
    g.translate(w, 0);
    g.scale(-1, 1);
  }
  if (mirror === "y") {
    g.translate(0, h);
    g.scale(1, -1);
  }
  g.drawImage(img, 0, 0, w, h);
  return c;
}
function example() {
  const w = 1240,
    h = 920;
  let seed = 84;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const front = canvas2d(w, h),
    back = canvas2d(w, h);
  const a = ctx(front),
    b = ctx(back);
  function line(g, x, y, u, v, color, width = 1) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, v);
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  }
  for (const g of [a, b]) {
    g.fillStyle = "#fbf5e2";
    g.fillRect(0, 0, w, h);
    g.lineWidth = 1;
    g.strokeStyle = "#948d6a";
    g.strokeRect(43, 42, w - 86, h - 84);
    line(g, 72, 130, 1168, 130, "#4e6857", 2);
    line(g, 72, 810, 1168, 810, "#4e6857", 2);
  }
  function type(g, font, x, y, str, color = "#1f3e3b") {
    g.font = font;
    g.fillStyle = color;
    g.fillText(str, x, y);
  }
  type(a, "bold 32px Georgia", 78, 102, "THE FIELD HERBARIUM");
  type(a, "25px Georgia", 850, 101, "NOTEBOOK   /   No.  018");
  type(a, "italic 75px Georgia", 83, 238, "Ginkgo biloba");
  type(a, "bold 36px SimSun", 83, 315, "银 杏  ·  秋日观察");
  type(a, "22px Georgia", 83, 363, "11 OCT.     09 : 40      /      EAST GARDEN");
  const notes = [
    "风刚停，树下铺了一层金黄。",
    "从叶柄出发，细脉两两分开，",
    "沿着弧线一直延伸到叶缘。",
    "",
    "浅色的铅笔记号是采样位置。",
  ];
  notes.forEach((s, i) => type(a, "27px KaiTi, SimSun", 88, 483 + i * 51, s));
  type(a, "italic 24px Georgia", 78, 853, "Fan-shaped leaves   /   Dichotomous venation");
  type(a, "bold 23px Georgia", 1080, 853, "18  /  36");
  // Fine radiating veins with uneven lobes and a deep central notch.
  function leaf(x, y, rotation, scale, tint, base) {
    a.save();
    a.translate(x, y);
    a.rotate(rotation);
    a.scale(scale, scale);
    a.beginPath();
    a.moveTo(0, 0);
    a.bezierCurveTo(5, 62, -18, 95, -28, 178);
    a.strokeStyle = "#705e26";
    a.lineWidth = 6;
    a.stroke();
    a.lineWidth = 2;
    a.strokeStyle = "#d09d36";
    a.stroke();
    const points = [];
    a.beginPath();
    a.moveTo(0, 0);
    for (let i = 0; i <= 330; i++) {
      const k = i / 165 - 1,
        t = k * 1.01;
      const r =
        296 -
        63 * Math.exp(-Math.abs(k) * 32) +
        12 * Math.cos(7 * t) +
        4 * Math.sin(t * 53) -
        22 * k * k +
        rand() * 5;
      const px = r * Math.sin(t),
        py = -r * Math.cos(t);
      points.push([px, py]);
      a.lineTo(px, py);
    }
    a.closePath();
    const grad = a.createRadialGradient(0, 0, 24, 0, 0, 315);
    grad.addColorStop(0, base);
    grad.addColorStop(0.78, tint);
    grad.addColorStop(1, "#bf7825");
    a.fillStyle = grad;
    a.fill();
    a.strokeStyle = "#765722";
    a.lineWidth = 2.2;
    a.stroke();
    for (let i = 0; i < points.length; i++) {
      const [u, v] = points[i];
      a.beginPath();
      a.moveTo(0, 0);
      a.quadraticCurveTo(u * 0.36, v * 0.48, u, v);
      a.lineWidth = i % 10 === 0 ? 1.75 : 0.86;
      a.strokeStyle = i % 3 ? "#74482174" : "#fff8b199";
      a.stroke();
    }
    a.restore();
  }
  leaf(763, 582, -0.73, 0.73, "#a2ac4e", "#456747");
  leaf(864, 535, 0.35, 1.07, "#efb438", "#a47e36");
  leaf(908, 656, 1.08, 0.75, "#ed9334", "#b25a2f");
  line(a, 1014, 267, 1083, 192, "#a24938", 2);
  line(a, 1083, 192, 1148, 192, "#a24938", 2);
  type(a, "italic 23px Georgia", 1098, 181, "tip", "#ab503b");
  type(a, "italic 31px Georgia", 554, 744, "fig. 1", "#9d9588");
  line(a, 630, 731, 765, 668, "#aca59c", 2);
  a.beginPath();
  a.arc(794, 656, 30, 0, 2 * Math.PI);
  a.strokeStyle = "#aaa398";
  a.lineWidth = 2;
  a.stroke();
  type(b, "bold 32px Georgia", 78, 102, "BOTANICAL INDEX     /     19");
  const lines = [
    "After the last shower the paths were covered with fallen leaves.",
    "Late morning light crosses the small bridge at the end of the garden.",
    "Two branches grow from the same stem. One points toward the pond.",
    "The older leaves are yellow and fold gently along the middle.",
    "Mark the margin of each leaf and compare the network of veins.",
    "Keep a record of the height, shape and location of each specimen.",
    "Collect a second set in early spring, before the grass grows tall.",
    "Sketch the upper and lower surfaces using the same scale.",
  ];
  for (let i = 0; i < 14; i++) {
    type(
      b,
      i % 4 ? "34px Georgia" : "bold 31px Georgia",
      81,
      188 + 45 * i,
      lines[(i * 3 + 2) % lines.length],
      "#18201f",
    );
  }
  type(b, "italic 24px Georgia", 78, 853, "Field survey   /   Garden paths and specimens");
  const reverse = scaled(back, w, h, "x");
  const pose = { x: 12.5, y: -9, angle: 1 };
  const pattern = Veil.warp(Veil.cast(pixels(reverse), w, h), w, h, pose);
  const ink = pixels(front),
    raw = new Uint8ClampedArray(ink);
  for (let i = 0; i < w * h; i++) {
    const offset = (rand() - 0.5) * 4;
    for (let j = 0; j < 3; j++) raw[4 * i + j] = ink[4 * i + j] * (1 - pattern[i] * 0.36) + offset;
  }
  return { front: fromPixels(raw, w, h), back, clean: front, pose };
}
