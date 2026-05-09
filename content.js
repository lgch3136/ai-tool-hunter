// ── Floating button on text selection ──────────

let floatingBtn = null;

document.addEventListener('mouseup', () => {
  setTimeout(() => {
    const selection = window.getSelection();
    const text = selection?.toString().trim();
    if (!text || text.length < 2 || text.length > 60) {
      removeButton();
      return;
    }
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    showButton(rect, text);
  }, 10);
});

// Also on double-click
document.addEventListener('dblclick', () => {
  setTimeout(() => {
    const selection = window.getSelection();
    const text = selection?.toString().trim();
    if (text && text.length >= 2 && text.length <= 60) {
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      showButton(rect, text);
    }
  }, 10);
});

function showButton(rect, keyword) {
  removeButton();

  floatingBtn = document.createElement('div');
  floatingBtn.id = 'ai-th-btn';
  floatingBtn.textContent = '🔍 搜索';

  const gap = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const btnW = 110;
  const btnH = 36;

  // Position below selection, flip above if it would overflow bottom
  let arrowDown = false;
  let top = rect.bottom + gap;
  if (top + btnH > vh - 8) {
    top = rect.top - btnH - gap;
    arrowDown = true;
  }
  // Clamp to viewport
  top = Math.max(4, Math.min(top, vh - btnH - 4));

  // Center over selection, clamp horizontally
  let left = rect.left + rect.width / 2 - btnW / 2;
  left = Math.max(4, Math.min(left, vw - btnW - 4));

  if (arrowDown) floatingBtn.dataset.arrow = 'down';

  Object.assign(floatingBtn.style, {
    position: 'fixed',
    zIndex: '2147483647',
    left: left + 'px',
    top: top + 'px',
    width: btnW + 'px',
    height: btnH + 'px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
    color: '#fff',
    borderRadius: '8px',
    fontSize: '14px',
    fontWeight: '600',
    fontFamily: 'system-ui, -apple-system, "PingFang SC", sans-serif',
    cursor: 'pointer',
    boxShadow: '0 0 16px rgba(99,102,241,0.5), 0 2px 8px rgba(0,0,0,0.3)',
    userSelect: 'none',
    transition: 'box-shadow 0.15s',
  });

  floatingBtn.addEventListener('mouseenter', () => {
    floatingBtn.style.boxShadow = '0 0 24px rgba(99,102,241,0.7), 0 4px 12px rgba(0,0,0,0.4)';
  });
  floatingBtn.addEventListener('mouseleave', () => {
    floatingBtn.style.boxShadow = '0 0 16px rgba(99,102,241,0.5), 0 2px 8px rgba(0,0,0,0.3)';
  });
  floatingBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    searchTools(keyword);
  });

  document.body.appendChild(floatingBtn);
}

function removeButton() {
  if (floatingBtn) { floatingBtn.remove(); floatingBtn = null; }
}

document.addEventListener('click', (e) => {
  if (floatingBtn && e.target !== floatingBtn) removeButton();
});
document.addEventListener('scroll', removeButton, { passive: true });

// ── Search panel ───────────────────────────────

async function searchTools(keyword) {
  removeButton();
  const panel = createPanel();
  panel.innerHTML = `<div style="padding:32px;text-align:center;color:#94a3b8;">⏳ 正在 GitHub 搜索 "${keyword}"...</div>`;

  chrome.runtime.sendMessage({ type: 'SEARCH_GITHUB', keyword }, (res) => {
    if (chrome.runtime.lastError) {
      panel.innerHTML = `<div style="padding:32px;text-align:center;color:#ef4444;">❌ 通信失败，请刷新页面重试</div>`;
      return;
    }
    if (!res?.success) {
      panel.innerHTML = `<div style="padding:32px;text-align:center;color:#ef4444;">❌ ${res?.error || '搜索失败'}</div>`;
      return;
    }
    renderResults(panel, res.data, keyword);
  });
}

function createPanel() {
  const existing = document.getElementById('ai-th-panel');
  if (existing) existing.remove();
  const panel = document.createElement('div');
  panel.id = 'ai-th-panel';
  Object.assign(panel.style, {
    position: 'fixed', zIndex: '2147483646',
    top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
    width: '500px', maxHeight: '70vh', overflowY: 'auto',
    background: '#0f172a', border: '1px solid #1e293b',
    borderRadius: '16px', boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
    color: '#e2e8f0', fontFamily: 'system-ui, sans-serif',
  });
  document.body.appendChild(panel);
  setTimeout(() => {
    document.addEventListener('click', function closePanel(e) {
      if (!panel.contains(e.target)) {
        panel.remove();
        document.removeEventListener('click', closePanel);
      }
    });
  }, 0);
  return panel;
}

function renderResults(panel, repos, keyword) {
  if (!repos?.length) {
    panel.innerHTML = `<div style="padding:32px;text-align:center;color:#94a3b8;">😕 未找到 "${keyword}" 相关工具</div>`;
    return;
  }

  panel.innerHTML = `
    <div style="padding:20px;border-bottom:1px solid #1e293b;display:flex;justify-content:space-between;align-items:center">
      <span style="font-weight:700;font-size:16px">🔍 "${keyword}" — ${repos.length} 个结果</span>
      <button id="ai-th-close" style="background:none;border:none;color:#64748b;cursor:pointer;font-size:20px;padding:4px 8px">✕</button>
    </div>
    <div style="padding:8px">
      ${repos.map(r => `
        <div style="padding:16px;border-bottom:1px solid #1e293b">
          <a href="${r.url}" target="_blank" style="color:#818cf8;font-weight:700;font-size:15px;text-decoration:none;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${r.name}</a>
          <p style="color:#94a3b8;font-size:13px;margin:6px 0;line-height:1.5">${r.description || '暂无描述'}</p>
          <div style="display:flex;gap:12px;font-size:12px;color:#64748b;flex-wrap:wrap;margin-bottom:8px">
            <span>⭐ ${(r.stars||0).toLocaleString()}</span>
            ${r.language ? `<span>🔧 ${r.language}</span>` : ''}
          </div>
          <div style="display:flex;gap:8px">
            <button class="ai-th-save-btn" data-repo='${JSON.stringify(r).replace(/'/g, "&#39;")}' style="background:#6366f1;color:#fff;border:none;padding:6px 14px;border-radius:6px;cursor:pointer;font-size:13px">💾 收藏</button>
            <button class="ai-th-install-btn" data-clone="${r.cloneUrl||''}" style="background:#1e293b;color:#94a3b8;border:1px solid #334155;padding:6px 14px;border-radius:6px;cursor:pointer;font-size:13px">📋 复制安装</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;

  document.getElementById('ai-th-close')?.addEventListener('click', () => panel.remove());

  panel.querySelectorAll('.ai-th-save-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const repo = JSON.parse(btn.dataset.repo);
      chrome.runtime.sendMessage({ type: 'SAVE_TOOL', tool: repo }, (res) => {
        btn.textContent = res?.success ? '✅ 已收藏' : '⚠️ 失败';
        btn.style.background = res?.success ? '#10b981' : '#ef4444';
        if (res?.success) btn.disabled = true;
      });
    });
  });

  panel.querySelectorAll('.ai-th-install-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(`git clone ${btn.dataset.clone}`);
      btn.textContent = '✅ 已复制';
      setTimeout(() => btn.textContent = '📋 复制安装', 2000);
    });
  });
}
