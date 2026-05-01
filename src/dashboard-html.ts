export function getDashboardHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>ClaudeClaw OS — Mission Control</title>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
<style>
  :root {
    --bg: #0a0a0f;
    --surface: #13131a;
    --border: #1e1e2e;
    --accent: #4A9EFF;
    --accent2: #C77DFF;
    --text: #e0e0f0;
    --muted: #6b6b8a;
    --success: #4caf50;
    --danger: #f44336;
    --warn: #ff9800;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: var(--bg); color: var(--text); font-family: 'Segoe UI', system-ui, sans-serif; font-size: 14px; }
  header { background: var(--surface); border-bottom: 1px solid var(--border); padding: 12px 24px; display: flex; align-items: center; justify-content: space-between; }
  header h1 { font-size: 18px; font-weight: 700; background: linear-gradient(90deg, var(--accent), var(--accent2)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
  .live-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--success); animation: pulse 2s infinite; }
  @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.3} }
  nav { display: flex; gap: 4px; padding: 12px 24px; background: var(--surface); border-bottom: 1px solid var(--border); overflow-x: auto; }
  nav button { padding: 6px 14px; border-radius: 6px; border: 1px solid var(--border); background: transparent; color: var(--muted); cursor: pointer; white-space: nowrap; transition: all 0.15s; }
  nav button.active, nav button:hover { background: var(--accent); color: white; border-color: var(--accent); }
  main { padding: 24px; max-width: 1400px; margin: 0 auto; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 16px; }
  .card h3 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); margin-bottom: 8px; }
  .card .value { font-size: 28px; font-weight: 700; color: var(--accent); }
  .tab { display: none; }
  .tab.active { display: block; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--border); }
  th { font-size: 11px; text-transform: uppercase; color: var(--muted); }
  tr:hover td { background: rgba(74,158,255,0.05); }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 99px; font-size: 11px; font-weight: 600; }
  .badge-success { background: rgba(76,175,80,0.15); color: var(--success); }
  .badge-warn { background: rgba(255,152,0,0.15); color: var(--warn); }
  .badge-danger { background: rgba(244,67,54,0.15); color: var(--danger); }
  .badge-info { background: rgba(74,158,255,0.15); color: var(--accent); }
  .chart-wrap { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 16px; margin-bottom: 16px; }
  .section-title { font-size: 13px; font-weight: 600; color: var(--text); margin-bottom: 12px; }
  #conversation-list { max-height: 60vh; overflow-y: auto; }
  .msg { padding: 10px 14px; border-radius: 8px; margin-bottom: 8px; max-width: 85%; }
  .msg.user { background: rgba(74,158,255,0.1); border-left: 3px solid var(--accent); }
  .msg.assistant { background: rgba(199,125,255,0.1); border-left: 3px solid var(--accent2); }
  .msg .meta { font-size: 11px; color: var(--muted); margin-bottom: 4px; }
  .blur-toggle { cursor: pointer; font-size: 12px; padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border); background: transparent; color: var(--muted); }
  .privacy-blur .blur-target { filter: blur(6px); }
  input, select { background: var(--surface); border: 1px solid var(--border); color: var(--text); border-radius: 6px; padding: 6px 10px; font-size: 13px; }
  button.btn { padding: 7px 16px; border-radius: 6px; border: none; cursor: pointer; font-weight: 600; font-size: 13px; }
  .btn-primary { background: var(--accent); color: white; }
  .btn-danger { background: var(--danger); color: white; }
  .empty { text-align: center; color: var(--muted); padding: 40px; }
  #live-feed { max-height: 200px; overflow-y: auto; background: var(--bg); border: 1px solid var(--border); border-radius: 8px; padding: 10px; font-size: 12px; font-family: monospace; }
  .feed-line { padding: 2px 0; border-bottom: 1px solid var(--border); }
</style>
</head>
<body>
<header>
  <h1>⚡ ClaudeClaw OS</h1>
  <div style="display:flex;align-items:center;gap:12px">
    <div class="live-dot" id="live-indicator" title="Disconnected" style="background:var(--muted)"></div>
    <span style="color:var(--muted);font-size:12px" id="live-status">Connecting...</span>
    <button class="blur-toggle" onclick="toggleBlur()">🔒 Privacy</button>
  </div>
</header>

<nav>
  <button class="active" onclick="showTab('overview')">Overview</button>
  <button onclick="showTab('conversation')">Conversation</button>
  <button onclick="showTab('memory')">Memory</button>
  <button onclick="showTab('tokens')">Tokens</button>
  <button onclick="showTab('audit')">Audit</button>
  <button onclick="showTab('agents')">Agents</button>
  <button onclick="showTab('tasks')">Tasks</button>
  <button onclick="showTab('hive')">Hive Mind</button>
</nav>

<main>
<!-- Overview -->
<div id="tab-overview" class="tab active">
  <div class="grid">
    <div class="card"><h3>Total Messages</h3><div class="value" id="stat-msgs">—</div></div>
    <div class="card"><h3>Memories</h3><div class="value" id="stat-mems">—</div></div>
    <div class="card"><h3>Total Tokens</h3><div class="value" id="stat-tokens">—</div></div>
    <div class="card"><h3>Active Sessions</h3><div class="value" id="stat-sessions">—</div></div>
  </div>
  <div class="chart-wrap">
    <div class="section-title">Live Event Feed</div>
    <div id="live-feed"><div class="feed-line" style="color:var(--muted)">Waiting for events...</div></div>
  </div>
</div>

<!-- Conversation -->
<div id="tab-conversation" class="tab">
  <div style="display:flex;gap:8px;margin-bottom:16px">
    <input id="chat-id-input" placeholder="Chat ID" style="flex:1">
    <button class="btn btn-primary" onclick="loadConversation()">Load</button>
  </div>
  <div id="conversation-list" class="blur-target"></div>
</div>

<!-- Memory -->
<div id="tab-memory" class="tab">
  <div style="display:flex;gap:8px;margin-bottom:16px">
    <input id="mem-agent-input" placeholder="Agent ID (default: main)" style="flex:1">
    <button class="btn btn-primary" onclick="loadMemories()">Load</button>
  </div>
  <div class="card blur-target">
    <table>
      <thead><tr><th>ID</th><th>Summary</th><th>Importance</th><th>Salience</th><th>Pinned</th><th>Actions</th></tr></thead>
      <tbody id="memory-table-body"></tbody>
    </table>
  </div>
</div>

<!-- Tokens -->
<div id="tab-tokens" class="tab">
  <div class="chart-wrap">
    <div class="section-title">Token Usage (30 days)</div>
    <canvas id="token-chart" height="300"></canvas>
  </div>
</div>

<!-- Audit -->
<div id="tab-audit" class="tab">
  <div class="card">
    <table>
      <thead><tr><th>Time</th><th>Chat</th><th>Action</th><th>Detail</th></tr></thead>
      <tbody id="audit-table-body"></tbody>
    </table>
  </div>
</div>

<!-- Agents -->
<div id="tab-agents" class="tab">
  <div class="card" style="margin-bottom:16px">
    <table>
      <thead><tr><th>Agent ID</th></tr></thead>
      <tbody id="agents-table-body"></tbody>
    </table>
  </div>
</div>

<!-- Tasks -->
<div id="tab-tasks" class="tab">
  <div class="card">
    <table>
      <thead><tr><th>ID</th><th>Name</th><th>Status</th><th>Next Run</th><th>Cron</th></tr></thead>
      <tbody id="tasks-table-body"></tbody>
    </table>
  </div>
</div>

<!-- Hive Mind -->
<div id="tab-hive" class="tab">
  <div class="card blur-target">
    <table>
      <thead><tr><th>Time</th><th>Agent</th><th>Event</th><th>Payload</th></tr></thead>
      <tbody id="hive-table-body"></tbody>
    </table>
  </div>
</div>
</main>

<script>
const token = new URLSearchParams(location.search).get('token') || '';
const api = (path) => fetch(\`/api\${path}?token=\${token}\`).then(r => r.json());
let privacyBlur = false;
let tokenChart = null;

function showTab(name) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('nav button').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-' + name).classList.add('active');
  event.target.classList.add('active');
  if (name === 'memory') loadMemories();
  if (name === 'tokens') loadTokens();
  if (name === 'audit') loadAudit();
  if (name === 'agents') loadAgents();
  if (name === 'tasks') loadTasks();
  if (name === 'hive') loadHive();
}

function toggleBlur() {
  privacyBlur = !privacyBlur;
  document.body.classList.toggle('privacy-blur', privacyBlur);
}

function badge(status) {
  const map = { done: 'success', running: 'warn', error: 'danger', pending: 'info', queued: 'info', paused: 'warn' };
  const cls = map[status] || 'info';
  return \`<span class="badge badge-\${cls}">\${status}</span>\`;
}

function ts(ms) {
  return ms ? new Date(ms).toLocaleString() : '—';
}

async function loadStats() {
  const s = await api('/stats');
  document.getElementById('stat-msgs').textContent = s.totalMsgs?.toLocaleString() ?? '—';
  document.getElementById('stat-mems').textContent = s.totalMemories?.toLocaleString() ?? '—';
  document.getElementById('stat-tokens').textContent = s.totalTokens ? (s.totalTokens/1000).toFixed(1)+'K' : '—';
  document.getElementById('stat-sessions').textContent = s.activeSessions ?? '—';
}

async function loadConversation() {
  const chatId = document.getElementById('chat-id-input').value.trim();
  if (!chatId) return;
  const rows = await api('/conversations/' + chatId);
  const el = document.getElementById('conversation-list');
  el.innerHTML = rows.length === 0 ? '<div class="empty">No messages found</div>' :
    rows.map(m => \`<div class="msg \${m.role}"><div class="meta">\${m.role} · \${ts(m.created_at)}</div>\${escHtml(m.content.slice(0, 400))}</div>\`).join('');
}

async function loadMemories() {
  const agentId = document.getElementById('mem-agent-input').value.trim() || 'main';
  const rows = await api('/memories?agent_id=' + agentId);
  const tbody = document.getElementById('memory-table-body');
  tbody.innerHTML = rows.map(m => \`<tr>
    <td>\${m.id}</td>
    <td>\${escHtml(m.summary.slice(0, 100))}</td>
    <td>\${m.importance.toFixed(2)}</td>
    <td>\${m.salience.toFixed(2)}</td>
    <td>\${m.pinned ? '📌' : ''}</td>
    <td><button class="btn btn-danger" style="font-size:11px;padding:3px 8px" onclick="deleteMemory(\${m.id})">Delete</button></td>
  </tr>\`).join('');
}

async function deleteMemory(id) {
  await fetch(\`/api/memories/\${id}/delete?token=\${token}\`, { method: 'POST' });
  loadMemories();
}

async function loadTokens() {
  const rows = await api('/tokens');
  const labels = rows.map(r => r.day).reverse();
  const inputData = rows.map(r => r.input).reverse();
  const outputData = rows.map(r => r.output).reverse();
  const ctx = document.getElementById('token-chart').getContext('2d');
  if (tokenChart) tokenChart.destroy();
  tokenChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Input', data: inputData, backgroundColor: 'rgba(74,158,255,0.6)' },
        { label: 'Output', data: outputData, backgroundColor: 'rgba(199,125,255,0.6)' },
      ]
    },
    options: { responsive: true, scales: { x: { stacked: true }, y: { stacked: true, grid: { color: '#1e1e2e' } } }, plugins: { legend: { labels: { color: '#e0e0f0' } } } }
  });
}

async function loadAudit() {
  const rows = await api('/audit');
  const tbody = document.getElementById('audit-table-body');
  tbody.innerHTML = rows.map(r => \`<tr><td>\${ts(r.created_at)}</td><td>\${r.chat_id}</td><td>\${r.action}</td><td>\${escHtml((r.detail ?? '').slice(0, 80))}</td></tr>\`).join('');
}

async function loadAgents() {
  const rows = await api('/agents');
  document.getElementById('agents-table-body').innerHTML =
    rows.map(r => \`<tr><td>\${r.agent_id}</td></tr>\`).join('');
}

async function loadTasks() {
  const rows = await api('/tasks');
  const tbody = document.getElementById('tasks-table-body');
  tbody.innerHTML = rows.map(r => \`<tr>
    <td>\${r.id}</td>
    <td>\${escHtml(r.name)}</td>
    <td>\${badge(r.status)}</td>
    <td>\${ts(r.next_run_at)}</td>
    <td><code>\${r.cron_expression ?? '—'}</code></td>
  </tr>\`).join('');
}

async function loadHive() {
  const rows = await api('/hive');
  const tbody = document.getElementById('hive-table-body');
  tbody.innerHTML = rows.map(r => \`<tr>
    <td>\${ts(r.created_at)}</td>
    <td>\${r.agent_id}</td>
    <td>\${r.event_type}</td>
    <td><code>\${escHtml((r.payload ?? '').slice(0, 120))}</code></td>
  </tr>\`).join('');
}

function escHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// SSE Live feed
function connectSSE() {
  const es = new EventSource(\`/api/events?token=\${token}\`);
  const feed = document.getElementById('live-feed');
  const indicator = document.getElementById('live-indicator');
  const statusEl = document.getElementById('live-status');

  es.onopen = () => {
    indicator.style.background = 'var(--success)';
    statusEl.textContent = 'Live';
    feed.innerHTML = '';
  };

  es.onmessage = (e) => {
    const data = JSON.parse(e.data);
    if (data.type === 'connected') return;
    const line = document.createElement('div');
    line.className = 'feed-line';
    line.textContent = \`[\${new Date().toLocaleTimeString()}] \${data.type}: \${data.chatId ?? ''} \${(data.content ?? '').slice(0, 60)}\`;
    feed.insertBefore(line, feed.firstChild);
    if (feed.children.length > 50) feed.removeChild(feed.lastChild);
    loadStats();
  };

  es.onerror = () => {
    indicator.style.background = 'var(--danger)';
    statusEl.textContent = 'Disconnected';
    es.close();
    setTimeout(connectSSE, 5000);
  };
}

// Init
loadStats();
connectSSE();
setInterval(loadStats, 30000);
</script>
</body>
</html>`;
}
