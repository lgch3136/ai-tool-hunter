# AI Tool Hunter — Chrome Extension Implementation Plan

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** Build a Chrome extension that lets users select keywords on any webpage, search GitHub for matching tools, save them with auto-extracted metadata (description, install commands, usage), and quickly recall them via popup.

**Architecture:** Chrome Extension Manifest V3. Content script captures text selection → Background service worker queries GitHub API → Data stored in chrome.storage.local → Popup UI renders tool cards with search/filter/one-click copy.

**Tech Stack:** Vanilla JS (no framework), Chrome Extension APIs, GitHub REST API (unauthenticated, public repos only)

**Project Path:** `/Users/liugancheng/Documents/workbuddy/projects/ai-tool-hunter`

---

### Task 1: Create manifest.json and extension scaffold

**Objective:** Set up the Chrome extension shell with all entry points declared.

**Files:**
- Create: `manifest.json`
- Create: `icons/icon16.png`, `icons/icon48.png`, `icons/icon128.png` (placeholder SVGs converted to PNG)

**Step 1: Write manifest.json**

```json
{
  "manifest_version": 3,
  "name": "AI Tool Hunter",
  "version": "1.0.0",
  "description": "选中关键词，一键搜索GitHub工具，自动记录安装和使用方法",
  "permissions": ["storage", "activeTab", "scripting"],
  "host_permissions": ["https://api.github.com/*"],
  "background": {
    "service_worker": "background.js"
  },
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["content.js"],
      "css": ["content.css"]
    }
  ],
  "action": {
    "default_popup": "popup.html",
    "default_title": "AI Tool Hunter"
  },
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  }
}
```

**Step 2: Create placeholder icons**

Generate simple 16x16, 48x48, 128x128 PNG icon placeholders — a magnifying glass over a gear.

**Step 3: Create empty files**

Create: `background.js` (empty with console.log), `content.js` (empty), `content.css` (empty), `popup.html` (minimal HTML shell), `popup.js` (empty), `popup.css` (empty)

**Step 4: Verify**

Create a HTML test page that loads the extension in developer mode. Confirm manifest is valid and extension loads without errors in chrome://extensions.

---

### Task 2: Implement GitHub API search in background.js

**Objective:** Background service worker that accepts search queries and returns parsed GitHub repo results.

**Files:**
- Modify: `background.js`

**Step 1: Write GitHub search function**

```javascript
// background.js
const GITHUB_API = 'https://api.github.com';

async function searchGitHub(keyword) {
  const url = `${GITHUB_API}/search/repositories?q=${encodeURIComponent(keyword)}&sort=stars&order=desc&per_page=5`;
  const res = await fetch(url, {
    headers: { 'Accept': 'application/vnd.github.v3+json' }
  });
  if (!res.ok) throw new Error(`GitHub API error: ${res.status}`);
  const data = await res.json();
  return data.items.map(repo => ({
    id: repo.id,
    name: repo.full_name,
    url: repo.html_url,
    description: repo.description || '',
    stars: repo.stargazers_count,
    language: repo.language || '',
    topics: repo.topics || [],
    cloneUrl: repo.clone_url,
    updatedAt: repo.updated_at,
    owner: repo.owner?.login || '',
  }));
}

async function getRepoReadme(owner, repo) {
  const url = `${GITHUB_API}/repos/${owner}/${repo}/readme`;
  const res = await fetch(url, {
    headers: { 'Accept': 'application/vnd.github.v3.raw' }
  });
  if (!res.ok) return '';
  return await res.text();
}

// Listen for messages from content script & popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'SEARCH_GITHUB') {
    searchGitHub(request.keyword)
      .then(results => sendResponse({ success: true, data: results }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true; // async response
  }
  if (request.type === 'GET_README') {
    getRepoReadme(request.owner, request.repo)
      .then(content => sendResponse({ success: true, data: content }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
});
```

**Step 2: Add install command extraction**

```javascript
function extractInstallCommands(readme, repoUrl) {
  const commands = [];
  // npm install
  const npmMatch = readme.match(/npm\s+(install|i)\s+[^\s\n]+/g);
  if (npmMatch) commands.push(...npmMatch);
  // pip install
  const pipMatch = readme.match(/pip\s+install\s+[^\s\n]+/g);
  if (pipMatch) commands.push(...pipMatch);
  // git clone (fallback)
  if (commands.length === 0) {
    commands.push(`git clone ${repoUrl}`);
  }
  // brew install
  const brewMatch = readme.match(/brew\s+install\s+[^\s\n]+/g);
  if (brewMatch) commands.push(...brewMatch);
  return [...new Set(commands)].slice(0, 3);
}
```

**Step 3: Verify**

Load extension, open chrome://extensions console, manually call `searchGitHub('react')` from background console and verify JSON output.

---

### Task 3: Build content script — text selection detection and floating button

**Objective:** When user selects text on any page, show a floating "🔍 搜索工具" button near the selection.

**Files:**
- Modify: `content.js`
- Modify: `content.css`

**Step 1: Detect text selection**

```javascript
// content.js
document.addEventListener('mouseup', (e) => {
  const selection = window.getSelection();
  const text = selection?.toString().trim();
  if (!text || text.length < 2 || text.length > 50) {
    removeButton();
    return;
  }
  showButton(e.clientX, e.clientY, text);
});
```

**Step 2: Create floating button**

```javascript
let floatingBtn = null;

function showButton(x, y, keyword) {
  removeButton();
  floatingBtn = document.createElement('div');
  floatingBtn.id = 'ai-tool-hunter-btn';
  floatingBtn.innerHTML = '🔍 搜索工具';
  floatingBtn.style.cssText = `
    position: fixed; z-index: 2147483647;
    left: ${x + 10}px; top: ${y + 10}px;
    background: linear-gradient(135deg, #6366f1, #8b5cf6);
    color: #fff; padding: 8px 16px; border-radius: 8px;
    font-size: 14px; font-family: system-ui, sans-serif;
    cursor: pointer; box-shadow: 0 4px 16px rgba(99,102,241,0.4);
    transition: transform 0.15s; white-space: nowrap;
  `;
  floatingBtn.onclick = () => searchTools(keyword);
  document.body.appendChild(floatingBtn);
}

function removeButton() {
  if (floatingBtn) {
    floatingBtn.remove();
    floatingBtn = null;
  }
}

// Hide on scroll or click elsewhere
document.addEventListener('click', (e) => {
  if (e.target !== floatingBtn) removeButton();
});
document.addEventListener('scroll', removeButton);
```

**Step 3: Trigger search and show results panel**

```javascript
async function searchTools(keyword) {
  removeButton();
  // Show loading panel
  const panel = createPanel();
  panel.innerHTML = `<div style="padding:24px;color:#94a3b8;">⏳ 正在搜索 "${keyword}"...</div>`;

  chrome.runtime.sendMessage({ type: 'SEARCH_GITHUB', keyword }, (res) => {
    if (!res.success) {
      panel.innerHTML = `<div style="padding:24px;color:#ef4444;">❌ ${res.error}</div>`;
      return;
    }
    renderResults(panel, res.data, keyword);
  });
}

function createPanel() {
  const existing = document.getElementById('ai-tool-hunter-panel');
  if (existing) existing.remove();
  const panel = document.createElement('div');
  panel.id = 'ai-tool-hunter-panel';
  panel.style.cssText = `
    position: fixed; z-index: 2147483646;
    top: 50%; left: 50%; transform: translate(-50%, -50%);
    width: 480px; max-height: 70vh; overflow-y: auto;
    background: #0f172a; border: 1px solid #1e293b;
    border-radius: 16px; box-shadow: 0 20px 60px rgba(0,0,0,0.5);
    color: #e2e8f0; font-family: system-ui, sans-serif;
  `;
  document.body.appendChild(panel);
  // Close on click outside
  panel.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => panel.remove(), { once: true });
  return panel;
}
```

**Step 4: Render search results with save button**

```javascript
function renderResults(panel, repos, keyword) {
  panel.innerHTML = `
    <div style="padding:20px;border-bottom:1px solid #1e293b;display:flex;justify-content:space-between;align-items:center">
      <span style="font-weight:700;font-size:16px">🔍 "${keyword}" — ${repos.length} 个结果</span>
      <button onclick="this.closest('#ai-tool-hunter-panel').remove()" style="background:none;border:none;color:#64748b;cursor:pointer;font-size:18px">✕</button>
    </div>
    <div style="padding:12px">
      ${repos.map(r => `
        <div style="padding:16px;border-bottom:1px solid #1e293b;display:flex;gap:12px;align-items:flex-start">
          <div style="flex:1">
            <a href="${r.url}" target="_blank" style="color:#818cf8;font-weight:700;font-size:15px;text-decoration:none">${r.name}</a>
            <p style="color:#94a3b8;font-size:13px;margin:6px 0">${r.description || '暂无描述'}</p>
            <div style="display:flex;gap:12px;font-size:12px;color:#64748b">
              <span>⭐ ${r.stars}</span>
              <span>🔧 ${r.language || 'N/A'}</span>
            </div>
          </div>
          <button data-repo='${JSON.stringify(r).replace(/'/g, "&#39;")}' 
            onclick="saveTool(this)" 
            style="background:#6366f1;color:#fff;border:none;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:13px;white-space:nowrap">
            💾 收藏
          </button>
        </div>
      `).join('')}
    </div>
  `;
}
```

**Step 5: Save tool function (inline)**

```javascript
function saveTool(btn) {
  const repo = JSON.parse(btn.dataset.repo);
  chrome.runtime.sendMessage({ type: 'SAVE_TOOL', tool: {
    ...repo,
    savedAt: new Date().toISOString(),
    tags: [],
    notes: '',
    installCommand: '',
  }}, (res) => {
    if (res.success) {
      btn.textContent = '✅ 已收藏';
      btn.style.background = '#10b981';
    }
  });
}
```

**Step 6: Verify**

Load any webpage, select a word like "react", verify floating button appears. Click, verify loading panel shows, then results render.

---

### Task 4: Implement tool storage in background.js

**Objective:** Store and retrieve saved tools using chrome.storage.local.

**Files:**
- Modify: `background.js`

**Step 1: Add storage functions**

```javascript
const STORAGE_KEY = 'ai_tool_hunter_tools';

async function getTools() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return result[STORAGE_KEY] || [];
}

async function saveTool(tool) {
  const tools = await getTools();
  // Prevent duplicates
  if (tools.find(t => t.id === tool.id)) {
    return { success: false, error: '工具已存在' };
  }
  tools.unshift(tool);
  await chrome.storage.local.set({ [STORAGE_KEY]: tools });
  return { success: true };
}

async function deleteTool(toolId) {
  const tools = await getTools();
  const filtered = tools.filter(t => t.id !== toolId);
  await chrome.storage.local.set({ [STORAGE_KEY]: filtered });
  return { success: true };
}

async function updateTool(toolId, updates) {
  const tools = await getTools();
  const idx = tools.findIndex(t => t.id === toolId);
  if (idx === -1) return { success: false, error: '工具未找到' };
  tools[idx] = { ...tools[idx], ...updates };
  await chrome.storage.local.set({ [STORAGE_KEY]: tools });
  return { success: true };
}
```

**Step 2: Add message handlers**

Add to existing `chrome.runtime.onMessage` listener:
```javascript
if (request.type === 'SAVE_TOOL') { ... }
if (request.type === 'GET_TOOLS') { ... }
if (request.type === 'DELETE_TOOL') { ... }
if (request.type === 'UPDATE_TOOL') { ... }
```

**Step 3: Verify**

From chrome://extensions console, call save, get, delete functions and verify storage persists across extension reloads.

---

### Task 5: Build popup UI — tool library

**Objective:** Popup that displays all saved tools in a card-based layout with search, filter, and one-click command copy.

**Files:**
- Modify: `popup.html`
- Modify: `popup.css`
- Modify: `popup.js`

**Step 1: Write popup.html**

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <link rel="stylesheet" href="popup.css">
</head>
<body>
  <div id="app">
    <header class="header">
      <h1>🛠️ AI Tool Hunter</h1>
      <span id="tool-count" class="count">0 个工具</span>
    </header>
    <div class="search-bar">
      <input id="search-input" type="text" placeholder="搜索已收藏的工具..." />
    </div>
    <div class="filter-bar">
      <button class="filter-btn active" data-filter="all">全部</button>
      <button class="filter-btn" data-filter="javascript">JavaScript</button>
      <button class="filter-btn" data-filter="python">Python</button>
      <button class="filter-btn" data-filter="typescript">TypeScript</button>
    </div>
    <div id="tool-list" class="tool-list"></div>
    <div id="empty-state" class="empty-state">
      <div class="empty-icon">🔍</div>
      <p>还没有收藏任何工具</p>
      <p class="hint">在任何网页上选中关键词，点击浮动按钮搜索并收藏</p>
    </div>
  </div>
  <script src="popup.js"></script>
</body>
</html>
```

**Step 2: Write popup.css — dark tech theme**

Dark theme matching the Linear-inspired design: #0f172a bg, #6366f1 accent, card-based layout, smooth transitions.

Include styles for:
- `.header` — gradient accent bar
- `.search-bar input` — rounded search input
- `.filter-bar` — horizontal pill buttons
- `.tool-card` — card with name, description, stats, copy button
- `.command-block` — monospace code block with copy
- `.empty-state` — centered illustration
- `.tag` — small colored tag pills
- Animations: fadeIn for cards

**Step 3: Write popup.js**

```javascript
// Load tools on open
document.addEventListener('DOMContentLoaded', async () => {
  const tools = await loadTools();
  renderTools(tools);
  setupSearch();
  setupFilters();
});

async function loadTools() {
  return new Promise(resolve => {
    chrome.runtime.sendMessage({ type: 'GET_TOOLS' }, res => {
      resolve(res?.data || []);
    });
  });
}

function renderTools(tools, filter = 'all') {
  const filtered = filter === 'all' ? tools : tools.filter(t => t.language?.toLowerCase() === filter);
  const list = document.getElementById('tool-list');
  const empty = document.getElementById('empty-state');
  const count = document.getElementById('tool-count');
  
  count.textContent = `${tools.length} 个工具`;
  
  if (filtered.length === 0) {
    list.innerHTML = '';
    empty.style.display = 'flex';
    return;
  }
  
  empty.style.display = 'none';
  list.innerHTML = filtered.map(tool => `
    <div class="tool-card">
      <div class="tool-header">
        <a href="${tool.url}" target="_blank" class="tool-name">${tool.name}</a>
        <button class="copy-btn" data-cmd="git clone ${tool.cloneUrl}" title="复制安装命令">
          📋 安装
        </button>
      </div>
      <p class="tool-desc">${tool.description || '暂无描述'}</p>
      <div class="tool-meta">
        <span class="tag">⭐ ${tool.stars}</span>
        <span class="tag">🔧 ${tool.language || 'N/A'}</span>
        ${tool.topics.slice(0,2).map(t => `<span class="tag topic">${t}</span>`).join('')}
      </div>
      <div class="tool-actions">
        <button class="action-btn" onclick="quickCommand('${tool.id}', 'install')">📥 安装命令</button>
        <button class="action-btn" onclick="quickCommand('${tool.id}', 'usage')">📖 使用说明</button>
        <button class="action-btn danger" onclick="deleteTool(${tool.id})">🗑️</button>
      </div>
    </div>
  `).join('');
  
  // Setup copy buttons
  document.querySelectorAll('.copy-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      const cmd = btn.dataset.cmd;
      await navigator.clipboard.writeText(cmd);
      btn.textContent = '✅ 已复制';
      setTimeout(() => btn.textContent = '📋 安装', 2000);
    });
  });
}

// Quick command popup
function quickCommand(toolId, type) {
  // Fetch README from background, extract relevant commands, show in a modal
  chrome.runtime.sendMessage({ type: 'GET_TOOLS' }, async (res) => {
    const tool = res.data.find(t => t.id === toolId);
    if (!tool) return;
    showCommandModal(tool, type);
  });
}

function showCommandModal(tool, type) {
  // Show modal with install/usage commands
  // If type === 'install': show `git clone`, `npm install`, `pip install` etc.
  // If type === 'usage': show README preview
}
```

**Step 4: Add command modal**

A centered overlay modal with:
- Install commands (git clone, npm/pip/brew)
- Usage instructions (extracted from README)
- Copy-to-clipboard for each command

**Step 5: Verify**

Click extension icon, verify popup opens. Add test tools via console, verify they render. Test search, filter, copy, delete.

---

### Task 6: Polish — extract install commands from README

**Objective:** When user clicks "安装命令", background fetches README and extracts actual install commands.

**Files:**
- Modify: `background.js`
- Modify: `popup.js`

Add a new message type `FETCH_INSTALL_COMMANDS` that:
1. Receives owner and repo name
2. Fetches README via GitHub API
3. Extracts install commands using regex (npm/pip/brew/git clone/docker)
4. Returns formatted list of commands

In popup.js, the `quickCommand('install')` handler calls this and shows extracted commands in the modal.

---

### Task 7: Add export/import functionality

**Objective:** Users can export their tool library as JSON and import later.

**Files:**
- Modify: `popup.html` (add export/import buttons)
- Modify: `popup.js` (export/import logic)

Export: Download JSON file of all tools.
Import: File picker to load JSON, merge with existing (dedup by id).

---

### Task 8: Final polish and testing

**Objective:** Final QA, edge cases, and icon generation.

- Generate proper icons (SVG magnifying glass + gear)
- Handle GitHub API rate limiting (show helpful message)
- Handle empty search results
- Handle very long tool names/descriptions
- Test on popular sites (GitHub, Reddit, Twitter, Chinese sites)
- Add keyboard shortcut (Ctrl+Shift+H to open popup)
- Ensure responsive popup width (400px min, 600px max)
