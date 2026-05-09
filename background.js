console.log('AI Tool Hunter background ready');

const GITHUB_API = 'https://api.github.com';
const STORAGE_KEY = 'ai_tool_hunter_tools';

// ── GitHub API ──────────────────────────────

async function searchGitHub(keyword) {
  const url = `${GITHUB_API}/search/repositories?q=${encodeURIComponent(keyword)}&sort=stars&order=desc&per_page=5`;
  const res = await fetch(url, {
    headers: { 'Accept': 'application/vnd.github.v3+json' }
  });
  if (!res.ok) {
    if (res.status === 403) throw new Error('GitHub API 速率限制，请稍后再试');
    throw new Error(`GitHub API error: ${res.status}`);
  }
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

function extractInstallCommands(readme, cloneUrl) {
  const commands = [];
  const npmMatch = readme.match(/npm\s+(install|i)\s+[^\s\n]+/g);
  if (npmMatch) commands.push(...npmMatch);
  const pipMatch = readme.match(/pip\s+install\s+[^\s\n]+/g);
  if (pipMatch) commands.push(...pipMatch);
  const brewMatch = readme.match(/brew\s+install\s+[^\s\n]+/g);
  if (brewMatch) commands.push(...brewMatch);
  const dockerMatch = readme.match(/docker\s+(pull|run)\s+[^\s\n]+/g);
  if (dockerMatch) commands.push(...dockerMatch);
  if (cloneUrl) commands.push(`git clone ${cloneUrl}`);
  return [...new Set(commands)].slice(0, 3);
}

// ── Storage ──────────────────────────────────

async function getTools() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return result[STORAGE_KEY] || [];
}

async function saveTool(tool) {
  const tools = await getTools();
  if (tools.find(t => t.id === tool.id)) {
    return { success: false, error: '工具已存在' };
  }
  tool.savedAt = new Date().toISOString();
  tool.tags = tool.tags || [];
  tool.notes = tool.notes || '';
  tools.unshift(tool);
  await chrome.storage.local.set({ [STORAGE_KEY]: tools });
  return { success: true, data: tool };
}

async function deleteTool(toolId) {
  const tools = await getTools();
  const filtered = tools.filter(t => t.id !== toolId);
  await chrome.storage.local.set({ [STORAGE_KEY]: filtered });
  return { success: true };
}

// ── Message Router ───────────────────────────

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'SEARCH_GITHUB') {
    searchGitHub(request.keyword)
      .then(data => sendResponse({ success: true, data }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
  if (request.type === 'GET_README') {
    getRepoReadme(request.owner, request.repo)
      .then(data => sendResponse({ success: true, data }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
  if (request.type === 'SAVE_TOOL') {
    saveTool(request.tool)
      .then(data => sendResponse(data))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
  if (request.type === 'GET_TOOLS') {
    getTools()
      .then(data => sendResponse({ success: true, data }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
  if (request.type === 'DELETE_TOOL') {
    deleteTool(request.toolId)
      .then(data => sendResponse(data))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
  if (request.type === 'FETCH_INSTALL_COMMANDS') {
    getRepoReadme(request.owner, request.repo)
      .then(readme => {
        const commands = extractInstallCommands(readme, request.cloneUrl);
        sendResponse({ success: true, data: commands });
      })
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
});
