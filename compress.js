// ── Image Compressor Engine ──────────────────
// Pure Canvas API, zero external dependencies
// Uses binary search on quality to hit target file size

let originalFile = null;
let originalImage = null;
let originalWidth = 0;
let originalHeight = 0;
let compressedBlob = null;
let compressedDataUrl = null;

// ── DOM Refs ─────────────────────────────────
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const fileName = document.getElementById('file-name');
const targetWidth = document.getElementById('target-width');
const targetHeight = document.getElementById('target-height');
const targetSize = document.getElementById('target-size');
const targetUnit = document.getElementById('target-unit');
const lockRatio = document.getElementById('lock-ratio');
const compressBtn = document.getElementById('compress-btn');
const progressWrap = document.getElementById('progress-wrap');
const progressFill = document.getElementById('progress-fill');
const progressText = document.getElementById('progress-text');
const resultSection = document.getElementById('result-section');
const errorMsg = document.getElementById('error-msg');
const downloadBtn = document.getElementById('download-btn');
const resetBtn = document.getElementById('reset-btn');

// ── Tab Navigation ──────────────────────────
function switchTab(tab) {
  if (tab === 'tools') {
    // Go back to popup tools page
    window.location.href = 'popup.html';
    return;
  }
  // Already on compress page — just update active state
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelector(`[data-tab="${tab}"]`)?.classList.add('active');
}

// ── Drop Zone ───────────────────────────────
dropZone.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('dragover');
});
dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('dragover');
});
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  const file = e.dataTransfer.files[0];
  if (file) handleFile(file);
});

fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) handleFile(file);
});

function handleFile(file) {
  if (!file.type.startsWith('image/')) {
    showError('请选择图片文件（JPG/PNG/WebP/GIF 等）');
    return;
  }

  originalFile = file;
  fileName.textContent = file.name;
  fileName.style.display = 'block';
  hideError();

  // Load image to get dimensions
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      originalImage = img;
      originalWidth = img.naturalWidth;
      originalHeight = img.naturalHeight;

      // Auto-fill dimensions if empty
      if (!targetWidth.value) targetWidth.value = originalWidth;
      if (!targetHeight.value) targetHeight.value = originalHeight;

      compressBtn.disabled = false;
      dropZone.querySelector('.drop-zone-text').textContent = '✅ 已加载，可以调整参数';
    };
    img.onerror = () => showError('无法读取图片，文件可能已损坏');
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// ── Lock Aspect Ratio Auto-calc ─────────────
targetWidth.addEventListener('input', () => {
  if (lockRatio.checked && originalHeight > 0) {
    const w = parseInt(targetWidth.value);
    if (w > 0) {
      const h = Math.round(w * originalHeight / originalWidth);
      targetHeight.value = h;
    }
  }
});
targetHeight.addEventListener('input', () => {
  if (lockRatio.checked && originalWidth > 0) {
    const h = parseInt(targetHeight.value);
    if (h > 0) {
      const w = Math.round(h * originalWidth / originalHeight);
      targetWidth.value = w;
    }
  }
});

// ── Compress Button ─────────────────────────
compressBtn.addEventListener('click', startCompression);

async function startCompression() {
  // Validate inputs
  const tw = parseInt(targetWidth.value);
  const th = parseInt(targetHeight.value);
  const tsVal = parseFloat(targetSize.value);
  const tsUnit = targetUnit.value;

  if (!tw || tw <= 0 || !th || th <= 0) {
    showError('请输入有效的目标宽度和高度');
    return;
  }
  if (!tsVal || tsVal <= 0) {
    showError('请输入有效的目标文件大小');
    return;
  }

  // Convert target size to bytes
  let targetBytes;
  if (tsUnit === 'MB') {
    targetBytes = tsVal * 1024 * 1024;
  } else {
    targetBytes = tsVal * 1024;
  }

  // Get format
  const format = document.querySelector('input[name="format"]:checked').value;
  const mimeType = `image/${format}`;

  // Disable button, show progress
  compressBtn.disabled = true;
  compressBtn.textContent = '⏳ 压缩中...';
  progressWrap.classList.remove('hidden');
  progressFill.style.width = '0%';
  resultSection.classList.remove('visible');
  hideError();

  // Small delay to let UI update
  await sleep(50);

  try {
    const result = await compressImage(originalImage, tw, th, targetBytes, mimeType, format);

    compressedBlob = result.blob;
    compressedDataUrl = result.dataUrl;

    showResults(result, targetBytes);
    toast('压缩完成！');
  } catch (err) {
    showError('压缩失败：' + err.message);
    compressBtn.disabled = false;
    compressBtn.textContent = '🗜️ 开始压缩';
  } finally {
    progressWrap.classList.add('hidden');
  }
}

// ── Core Compression Engine ─────────────────
async function compressImage(img, targetW, targetH, targetBytes, mimeType, format) {
  const origBytes = originalFile.size;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  canvas.width = targetW;
  canvas.height = targetH;

  // For PNG, no quality param — just resize
  if (format === 'png') {
    updateProgress(30, '正在缩放图片...');
    await sleep(30);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    updateProgress(70, '正在编码 PNG...');
    await sleep(30);

    const blob = await canvasToBlob(canvas, mimeType);
    const dataUrl = canvas.toDataURL(mimeType);

    updateProgress(100, '完成');
    await sleep(200);

    return {
      blob,
      dataUrl,
      width: targetW,
      height: targetH,
      bytes: blob.size,
      quality: null,
      originalBytes: origBytes,
      format: 'PNG',
      hitTarget: blob.size <= targetBytes,
    };
  }

  // JPEG / WebP: binary search on quality
  let lo = 0.01;
  let hi = 0.95;
  let bestBlob = null;
  let bestDataUrl = null;
  let bestQuality = 0;

  // First try max quality — see how big it is
  updateProgress(10, '正在分析图片...');
  await sleep(30);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Check: if even the smallest quality is still bigger than target, warn later
  const minBlob = await encodeQuality(canvas, mimeType, lo);
  if (minBlob.size > targetBytes) {
    // Can't hit target even at minimum quality — use the smallest
    updateProgress(60, '无法达到最小目标，使用最低质量...');
    bestBlob = minBlob;
    bestQuality = lo;
  } else {
    // Check: if max quality is already smaller than target, no need to search
    const maxBlob = await encodeQuality(canvas, mimeType, hi);
    if (maxBlob.size <= targetBytes) {
      updateProgress(60, '高画质已满足目标大小...');
      bestBlob = maxBlob;
      bestQuality = hi;
    } else {
      // Binary search
      const maxIterations = 12;
      for (let i = 0; i < maxIterations; i++) {
        const mid = (lo + hi) / 2;
        const blob = await encodeQuality(canvas, mimeType, mid);

        const pct = 10 + Math.round((i / maxIterations) * 80);
        updateProgress(pct, `正在尝试质量 ${Math.round(mid * 100)}%（第 ${i + 1} 轮）...`);
        await sleep(20);

        if (blob.size <= targetBytes) {
          // This quality works, try higher
          bestBlob = blob;
          bestQuality = mid;
          lo = mid;
        } else {
          // Too big, try lower
          hi = mid;
        }

        // Close enough — stop early
        if (hi - lo < 0.005) break;
      }
    }
  }

  updateProgress(95, '正在生成预览...');
  await sleep(30);

  // Generate dataUrl for preview at bestQuality
  bestDataUrl = canvas.toDataURL(mimeType, bestQuality);

  updateProgress(100, '完成');
  await sleep(200);

  return {
    blob: bestBlob,
    dataUrl: bestDataUrl,
    width: targetW,
    height: targetH,
    bytes: bestBlob.size,
    quality: bestQuality,
    originalBytes: origBytes,
    format: format.toUpperCase(),
    hitTarget: bestBlob.size <= targetBytes,
  };
}

// Encode a specific quality level to a Blob
function encodeQuality(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob),
      mimeType,
      quality
    );
  });
}

function canvasToBlob(canvas, mimeType) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType);
  });
}

// ── Show Results ────────────────────────────
function showResults(result, targetBytesBytes) {
  // Show the section
  resultSection.classList.add('visible');
  resultSection.scrollIntoView({ behavior: 'smooth' });

  // Original info
  document.getElementById('orig-size-val').textContent = formatSize(result.originalBytes);
  document.getElementById('orig-dims').textContent = `${originalWidth} × ${originalHeight}`;

  // Compressed info
  document.getElementById('comp-size-val').textContent = formatSize(result.bytes);
  document.getElementById('comp-dims').textContent = `${result.width} × ${result.height}`;

  // Savings
  const saved = result.originalBytes - result.bytes;
  const pct = saved > 0 ? Math.round((saved / result.originalBytes) * 100) : 0;
  document.getElementById('savings-val').textContent = pct > 0 ? `-${pct}%` : '0%';

  // Quality used
  if (result.quality !== null) {
    document.getElementById('quality-used').textContent = `质量 ${Math.round(result.quality * 100)}%`;
  } else {
    document.getElementById('quality-used').textContent = 'PNG 无损';
  }

  // Ratio
  const ratio = (result.originalBytes / result.bytes).toFixed(1);
  document.getElementById('ratio-val').textContent = ratio + 'x';
  document.getElementById('format-used').textContent = result.format;

  // Warning if couldn't hit target
  if (!result.hitTarget) {
    showError(`⚠️ 注意：已使用最低质量参数，但压缩后（${formatSize(result.bytes)}）仍大于目标大小（${formatSize(targetBytesBytes)}）。请尝试更小的分辨率或选择 PNG 格式。`);
  }

  // Preview
  renderPreview(originalImage, result);

  // Enable download
  downloadBtn.disabled = false;

  // Re-enable compress button
  compressBtn.disabled = false;
  compressBtn.textContent = '🗜️ 开始压缩';
}

// ── Preview ─────────────────────────────────
function renderPreview(originalImg, result) {
  const wrap = document.getElementById('preview-images');
  wrap.innerHTML = '';

  const mode = document.querySelector('.preview-toggle-btn.active')?.dataset.preview || 'compressed';

  wrap.appendChild(createPreviewCard(originalImg.src, `${originalWidth}×${originalHeight}`, '原图'));
  if (mode === 'sidebyside') {
    wrap.appendChild(createPreviewCard(result.dataUrl, `${result.width}×${result.height}`, '压缩后'));
  } else if (mode === 'original') {
    // show only original
  } else {
    // compressed
    // already appended original, append compressed
    wrap.innerHTML = '';
    wrap.appendChild(createPreviewCard(result.dataUrl, `${result.width}×${result.height}`, '压缩后'));
  }
}

function createPreviewCard(src, dims, label) {
  const div = document.createElement('div');
  div.className = 'preview-wrap';
  div.innerHTML = `
    <img src="${src}" alt="${label}">
    <div class="preview-wrap-label">${label}（${dims}）</div>
  `;
  return div;
}

function switchPreview(mode) {
  document.querySelectorAll('.preview-toggle-btn').forEach(b => b.classList.remove('active'));
  document.querySelector(`[data-preview="${mode}"]`)?.classList.add('active');

  // Re-render — need result data (stored in global)
  if (!compressedDataUrl) return;

  const wrap = document.getElementById('preview-images');
  wrap.innerHTML = '';

  if (mode === 'original') {
    wrap.appendChild(createPreviewCard(originalImage.src, `${originalWidth}×${originalHeight}`, '原图'));
  } else if (mode === 'compressed') {
    wrap.appendChild(createPreviewCard(compressedDataUrl, `${compressedBlob ? Math.round(compressedDataUrl.length * 0.75 / 1024) + ' KB' : ''}`, '压缩后'));
  } else {
    wrap.appendChild(createPreviewCard(originalImage.src, `${originalWidth}×${originalHeight}`, '原图'));
    wrap.appendChild(createPreviewCard(compressedDataUrl, '', '压缩后'));
  }
}

// ── Download ────────────────────────────────
downloadBtn.addEventListener('click', () => {
  if (!compressedBlob) return;

  const baseName = originalFile.name.replace(/\.[^.]+$/, '');
  const format = document.querySelector('input[name="format"]:checked').value;
  const outName = `${baseName}_compressed.${format}`;

  const url = URL.createObjectURL(compressedBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = outName;
  a.click();
  URL.revokeObjectURL(url);

  toast(`已下载：${outName}`);
});

// ── Reset ───────────────────────────────────
resetBtn.addEventListener('click', () => {
  resultSection.classList.remove('visible');
  compressedBlob = null;
  compressedDataUrl = null;
  downloadBtn.disabled = true;
  compressBtn.disabled = false;
  compressBtn.textContent = '🗜️ 开始压缩';
  hideError();
  document.getElementById('preview-images').innerHTML = '';
});

// ── Progress ────────────────────────────────
function updateProgress(pct, text) {
  progressFill.style.width = pct + '%';
  progressText.textContent = text;
}

// ── Helpers ─────────────────────────────────
function formatSize(bytes) {
  if (bytes >= 1024 * 1024) {
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }
  if (bytes >= 1024) {
    return (bytes / 1024).toFixed(1) + ' KB';
  }
  return bytes + ' B';
}

function showError(msg) {
  errorMsg.textContent = msg;
  errorMsg.classList.add('visible');
}

function hideError() {
  errorMsg.classList.remove('visible');
}

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2000);
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}
