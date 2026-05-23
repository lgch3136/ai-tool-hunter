// ── State ────────────────────────────────────
let allTools = [];
let currentFilter = 'all';
let currentSearch = '';

// ── Init ─────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
document.getElementById('search-input').addEventListener('input', onSearch);
document.getElementById('modal-close').addEventListener('click', closeModal);
document.getElementById('export-btn').addEventListener('click', exportTools);
document.getElementById('import-btn').addEventListener('click', importTools);
document.getElementById('tab-compress').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('compress.html') });
});

async function init() {
  allTools = await loadTools();
  buildFilters();
  render();
}

async function loadTools() {
  return new Promise(resolve => {
    chrome.runtime.sendMessage({ type: 'GET_TOOLS' }, res => {
      resolve(res?.data || []);
    });
  });
}

// ── Filters ──────────────────────────────────
function buildFilters() {
  const languages = [...new Set(allTools.map(t => t.language).filter(Boolean))];
  const bar = document.getElementById('filter-bar');
  bar.innerHTML = `
    <button class="filter-btn active" data-filter="all">全部 (${allTools.length})</button>
    ${languages.map(l => `<button class="filter-btn" data-filter="${l}">${l}</button>`).join('')}
  `;
  bar.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      bar.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      render();
    });
  });
}

function onSearch(e) {
  currentSearch = e.target.value.toLowerCase();
  render();
}

// ── Render ───────────────────────────────────
function render() {
  const filtered = allTools.filter(t => {
    const matchFilter = currentFilter === 'all' || t.language === currentFilter;
    const matchSearch = !currentSearch || 
      t.name.toLowerCase().includes(currentSearch) ||
      (t.description || '').toLowerCase().includes(currentSearch);
    return matchFilter && matchSearch;
  });

  document.getElementById('tool-count').textContent = `${allTools.length} 个工具`;
  document.getElementById('empty-state').style.display = allTools.length === 0 ? 'flex' : 'none';

  const list = document.getElementById('tool-list');
  if (filtered.length === 0 && allTools.length > 0) {
    list.innerHTML = `<div style="text-align:center;padding:32px;color:var(--faint)">没有匹配的工具</div>`;
    return;
  }

  list.innerHTML = filtered.map((tool, i) => `
    <div class="tool-card" style="animation-delay:${i * 0.03}s">
      <div class="tool-header">
        <a href="${tool.url}" target="_blank" class="tool-name" title="${tool.name}">${tool.name}</a>
        <button class="copy-install-btn" data-clone="${tool.cloneUrl}" data-owner="${tool.owner}" data-repo="${tool.name.split('/')[1]||''}">
          📋 安装
        </button>
      </div>
      <p class="tool-desc">${tool.description || '暂无描述'}</p>
      <div class="tool-meta">
        <span class="tag stars">⭐ ${(tool.stars||0).toLocaleString()}</span>
        ${tool.language ? `<span class="tag lang">${tool.language}</span>` : ''}
        ${tool.topics?.slice(0,3).map(t => `<span class="tag">${t}</span>`).join('') || ''}
      </div>
      <div class="tool-actions">
        <button class="action-btn" onclick="showCommands('${tool.id}')">📖 命令</button>
        <button class="action-btn" onclick="openTool('${tool.url}')">🔗 打开</button>
        <button class="action-btn danger" onclick="removeTool(${tool.id})">🗑️</button>
      </div>
    </div>
  `).join('');

  // Setup install buttons
  list.querySelectorAll('.copy-install-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      const owner = btn.dataset.owner;
      const repo = btn.dataset.repo;
      const cloneUrl = btn.dataset.clone;

      btn.textContent = '⏳';
      chrome.runtime.sendMessage({ type: 'FETCH_INSTALL_COMMANDS', owner, repo, cloneUrl }, async (res) => {
        if (res?.success && res.data.length > 0) {
          await navigator.clipboard.writeText(res.data[0]);
          btn.textContent = '✅ 已复制';
          btn.classList.add('copied');
          toast('已复制安装命令');
        } else {
          await navigator.clipboard.writeText(`git clone ${cloneUrl}`);
          btn.textContent = '✅ git clone';
          btn.classList.add('copied');
          toast('已复制 git clone');
        }
        setTimeout(() => {
          btn.textContent = '📋 安装';
          btn.classList.remove('copied');
        }, 2000);
      });
    });
  });
}

// ── Command Modal ────────────────────────────
async function showCommands(toolId) {
  const tool = allTools.find(t => t.id === toolId);
  if (!tool) return;

  document.getElementById('modal-title').textContent = tool.name;
  const body = document.getElementById('modal-body');
  body.innerHTML = '<div style="color:var(--faint);padding:16px">⏳ 获取命令中...</div>';
  document.getElementById('cmd-modal').style.display = 'flex';

  const owner = tool.owner;
  const repo = tool.name.split('/')[1] || '';

  chrome.runtime.sendMessage({ type: 'FETCH_INSTALL_COMMANDS', owner, repo, cloneUrl: tool.cloneUrl }, (res) => {
    if (!res?.success || res.data.length === 0) {
      body.innerHTML = `
        <div class="cmd-block">
          <code>git clone ${tool.cloneUrl}</code>
          <button class="cmd-copy" data-cmd="git clone ${tool.cloneUrl}">复制</button>
        </div>
        <p style="color:var(--faint);font-size:12px;margin-top:8px">未找到特定安装命令，请查看项目 README</p>
      `;
    } else {
      body.innerHTML = res.data.map(cmd => `
        <div class="cmd-block">
          <code>${escapeHtml(cmd)}</code>
          <button class="cmd-copy" data-cmd="${escapeAttr(cmd)}">复制</button>
        </div>
      `).join('');
    }
    setupCmdCopyButtons();
  });
}

function setupCmdCopyButtons() {
  document.querySelectorAll('.cmd-copy').forEach(btn => {
    btn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(btn.dataset.cmd);
      btn.textContent = '✅';
      setTimeout(() => btn.textContent = '复制', 1500);
    });
  });
}

function closeModal() {
  document.getElementById('cmd-modal').style.display = 'none';
}

// ── Actions ─────────────────────────────────
function openTool(url) {
  chrome.tabs.create({ url });
}

async function removeTool(toolId) {
  return new Promise(resolve => {
    chrome.runtime.sendMessage({ type: 'DELETE_TOOL', toolId }, async (res) => {
      if (res.success) {
        allTools = allTools.filter(t => t.id !== toolId);
        buildFilters();
        render();
        toast('已删除');
      }
      resolve();
    });
  });
}

// ── Export / Import ──────────────────────────
async function exportTools() {
  const blob = new Blob([JSON.stringify(allTools, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ai-tool-hunter-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('导出成功');
}

async function importTools() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    try {
      const imported = JSON.parse(text);
      if (!Array.isArray(imported)) throw new Error('格式错误');
      let added = 0;
      for (const tool of imported) {
        return new Promise(resolve => {
          chrome.runtime.sendMessage({ type: 'SAVE_TOOL', tool }, (res) => {
            if (res.success) added++;
            resolve();
          });
        });
      }
      // Reload
      allTools = await loadTools();
      buildFilters();
      render();
      toast(`导入完成，新增 ${added} 个工具`);
    } catch (err) {
      toast('导入失败：' + err.message, true);
    }
  };
  input.click();
}

// ── Toast ────────────────────────────────────
function toast(msg, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.style.background = isError ? 'var(--red)' : 'var(--green)';
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2000);
}

// ── Utils ────────────────────────────────────
function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}
function escapeAttr(s) {
  return s.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
