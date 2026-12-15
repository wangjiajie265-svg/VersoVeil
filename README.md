# 纸背 · VersoVeil

[下载离线 HTML](https://github.com/wangjiajie265-svg/VersoVeil/releases/download/v0.1.0/VersoVeil.html) · [手机界面](docs/mobile.png) · MIT

纸薄，背面的字透过来了。把同一张纸的正反两面交给纸背，先找出背面笔迹在正面的位置，再有选择地提亮。可拖动分隔线检查细节，用保护笔保留容易误伤的铅笔注释。无需上传扫描件。

![A procedural ginkgo field notebook with mirrored print showing through the left side and a restored preview on the right](docs/preview.png)

## 快速试用

1. 打开文件，用内置银杏观察页试试。拖动分隔线，查看叶脉和纸面。点「提亮范围」检查哪里发生了变化。
2. 选入同一张纸的两面，PNG、JPEG 或 WebP 均可。第一张自选图片会清空两张样例。请使用接近相同的裁切，画面要平整、光线要均匀。
3. 背面默认左右翻转。若原件按短边上下翻页，改选「上下翻转」。在「背面投影」检查蓝紫色与透印的位置。手动偏移量以工作图像的像素为单位。
4. 透印强度为 0 时正面不变。请从较小的强度开始，特别留意浅色字迹。打开保护笔直接在图中涂画，完全涂满处保留原像素，边缘渐变。最多可撤销 128 笔。
5. 导出的 PNG 只包含处理后的正面。保留原始扫描件，重要文档请逐处核对。改换正面会清空笔迹保护区。

输入限每张 24 MB、3,200 万像素，短边至少 96 像素、长宽比不超过 5。工作图最长边不超过 3,200 像素，总计不超过 500 万像素，较大原图按比例缩小。正面决定导出分辨率。透明输入按白底处理，PNG 不保留原始扫描元数据。

## How it works

VersoVeil is a Chinese-language offline tool for reducing show-through in flat duplex scans. Open the file in a recent browser. Select front (**正面**) and reverse (**背面**) scans. Inspect alignment, adjust strength (**透印强度**) and paint protected areas (**保护笔**). Export a PNG using the top-right button.

- Estimate paper white from high per-channel percentiles. Isolate dark ink on the reverse side and soften it with two box passes. This limits feedback from pale ghosts already on the reverse.
- Sample up to 1,024 pairs of reverse-ink anchors and nearby clear controls. On a preview up to 744 pixels long, compare their correspondence with faint front-side shadows. A WebGL2 fragment program scores 12,321 translation and rotation hypotheses. A CPU implementation handles missing WebGL2. Both refine locally on the CPU.
- Reject weak matches by a held-out contrast test and separation from distant competing poses. These empirical thresholds can miss plausible false matches. When uncertain, automatic correction is zero. Manual positioning bypasses the automatic confidence gate.
- At working resolution, refine by minimizing a robust photometric residual over a sampled ink mask, jointly estimating translation, angle and a nuisance gain. Estimate the final attenuation from a lower quantile of darkness-to-projection ratios.
- Model visible channels as front color times `1 - strength × aligned shadow`. Invert conservatively with a paper-white ceiling, reduced response on darker or saturated ink, and the painted exclusion mask. The brightness map visualizes the size of the correction.

The model handles small translations and rotations. It does not infer perspective, local paper warps or missing ink. A matching aspect ratio does not guarantee matching crops. Thin gray marks can coincide with reverse strokes. Keep original scans and inspect at working resolution before relying on the result. This is a visual cleanup utility.

## Check the result

The original built-in fixture draws a botanical notebook and independent reverse-side text locally. It applies a known 12.5 px horizontal offset, −9 px vertical offset, 1° rotation, 36% attenuation and a small noise term. In one Windows Edge run the mean absolute RGB error versus the clean synthetic page fell from **5.56 to 1.16** on an 8-bit scale. This fixture shares the application's optical model. Different fonts and browsers can change the numbers, and the test does not measure performance on physical paper.

```sh
python build.py
node --test tests/core.test.js
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

Python 3.10+ creates `dist/VersoVeil.html` using only its standard library. The Node tests exercise a second seeded fixture with independent ink, noise, subpixel registration, blank pages and fully protected pixels. The offline browser test checks five widths, comparison dragging, brush coverage, undo, PNG dimensions, a file round trip, CPU fallback and a mismatched blank reverse. No external assets or network calls at runtime.
