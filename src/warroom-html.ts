export function getWarRoomHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>ClaudeClaw War Room</title>
<style>
  :root { --bg: #050508; --surface: #0d0d14; --border: #1a1a2e; --gold: #c9a84c; --text: #e8e0d0; --muted: #6b6b8a; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: var(--bg); color: var(--text); font-family: 'Palatino Linotype', Georgia, serif; height: 100vh; display: flex; flex-direction: column; }
  header { background: var(--surface); border-bottom: 1px solid var(--gold); padding: 16px 24px; display: flex; align-items: center; justify-content: space-between; }
  header h1 { font-size: 22px; font-weight: 400; letter-spacing: 0.1em; color: var(--gold); }
  header h1 span { font-size: 13px; color: var(--muted); display: block; letter-spacing: 0.05em; }
  .war-room { display: flex; flex: 1; overflow: hidden; }
  .personas { width: 200px; background: var(--surface); border-right: 1px solid var(--border); padding: 16px; overflow-y: auto; }
  .persona { padding: 10px 12px; border-radius: 8px; margin-bottom: 8px; border: 1px solid var(--border); cursor: pointer; transition: all 0.2s; }
  .persona:hover, .persona.speaking { border-color: var(--gold); background: rgba(201,168,76,0.08); }
  .persona .name { font-size: 13px; font-weight: 600; color: var(--gold); }
  .persona .house { font-size: 11px; color: var(--muted); margin-top: 2px; }
  .room { flex: 1; display: flex; flex-direction: column; }
  .transcript { flex: 1; overflow-y: auto; padding: 20px; }
  .utterance { margin-bottom: 16px; }
  .utterance .speaker { font-size: 12px; color: var(--gold); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 4px; }
  .utterance .text { background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 12px 16px; line-height: 1.6; font-size: 14px; }
  .controls { background: var(--surface); border-top: 1px solid var(--border); padding: 16px 24px; display: flex; gap: 12px; align-items: center; }
  button.war-btn { padding: 10px 20px; border-radius: 8px; border: 1px solid var(--gold); background: transparent; color: var(--gold); cursor: pointer; font-family: inherit; font-size: 13px; letter-spacing: 0.05em; transition: all 0.2s; }
  button.war-btn:hover { background: rgba(201,168,76,0.1); }
  button.war-btn.active { background: var(--gold); color: var(--bg); }
  .status { font-size: 12px; color: var(--muted); margin-left: auto; }
  .wave { display: flex; gap: 3px; align-items: center; }
  .wave span { width: 3px; height: 16px; background: var(--gold); border-radius: 2px; animation: wave 1.2s ease-in-out infinite; }
  .wave span:nth-child(2) { animation-delay: 0.2s; }
  .wave span:nth-child(3) { animation-delay: 0.4s; }
  @keyframes wave { 0%,100%{transform:scaleY(0.4)} 50%{transform:scaleY(1)} }
  #connect-btn.connected { border-color: #4caf50; color: #4caf50; }
  .empty-room { text-align: center; padding: 60px; color: var(--muted); font-size: 16px; }
</style>
</head>
<body>
<header>
  <h1>⚔️ War Room<span>ClaudeClaw OS — Multi-Agent Voice Council</span></h1>
  <div class="wave" id="audio-wave" style="display:none"><span></span><span></span><span></span></div>
</header>
<div class="war-room">
  <div class="personas">
    <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:0.1em;margin-bottom:12px">Council</div>
    <div class="persona" id="persona-tyrion" onclick="selectPersona('tyrion')">
      <div class="name">Tyrion</div>
      <div class="house">Strategist · Lannister</div>
    </div>
    <div class="persona" id="persona-daenerys" onclick="selectPersona('daenerys')">
      <div class="name">Daenerys</div>
      <div class="house">Leader · Targaryen</div>
    </div>
    <div class="persona" id="persona-ned" onclick="selectPersona('ned')">
      <div class="name">Ned</div>
      <div class="house">Ethics · Stark</div>
    </div>
    <div class="persona" id="persona-cersei" onclick="selectPersona('cersei')">
      <div class="name">Cersei</div>
      <div class="house">Devil's Advocate · Lannister</div>
    </div>
    <div class="persona" id="persona-bran" onclick="selectPersona('bran')">
      <div class="name">Bran</div>
      <div class="house">Research · Three-Eyed Raven</div>
    </div>
  </div>
  <div class="room">
    <div class="transcript" id="transcript">
      <div class="empty-room">🔥 Connect to the War Room to begin the council...</div>
    </div>
    <div class="controls">
      <button class="war-btn" id="connect-btn" onclick="toggleConnect()">Connect</button>
      <button class="war-btn" id="mic-btn" onclick="toggleMic()" disabled>🎙 Speak</button>
      <button class="war-btn" id="mute-btn" onclick="toggleMute()">🔊 Audio On</button>
      <span class="status" id="status-text">Disconnected</span>
    </div>
  </div>
</div>
<script>
let ws = null;
let connected = false;
let micActive = false;
let muted = false;
let mediaRecorder = null;
let selectedPersona = 'tyrion';

function selectPersona(id) {
  document.querySelectorAll('.persona').forEach(p => p.classList.remove('speaking'));
  document.getElementById('persona-' + id)?.classList.add('speaking');
  selectedPersona = id;
}

function toggleConnect() {
  if (connected) {
    ws?.close();
    connected = false;
    document.getElementById('connect-btn').textContent = 'Connect';
    document.getElementById('connect-btn').classList.remove('connected');
    document.getElementById('mic-btn').disabled = true;
    document.getElementById('status-text').textContent = 'Disconnected';
  } else {
    const wsUrl = 'ws://' + location.hostname + ':7860/ws';
    ws = new WebSocket(wsUrl);
    ws.onopen = () => {
      connected = true;
      document.getElementById('connect-btn').textContent = 'Disconnect';
      document.getElementById('connect-btn').classList.add('connected');
      document.getElementById('mic-btn').disabled = false;
      document.getElementById('status-text').textContent = 'Connected to War Room';
      addUtterance('System', 'War Room connection established. The council awaits.');
    };
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'transcript') addUtterance(msg.speaker, msg.text);
        if (msg.type === 'audio' && !muted) playAudio(msg.data);
      } catch {}
    };
    ws.onclose = () => {
      connected = false;
      document.getElementById('connect-btn').textContent = 'Connect';
      document.getElementById('connect-btn').classList.remove('connected');
      document.getElementById('mic-btn').disabled = true;
      document.getElementById('status-text').textContent = 'Disconnected';
    };
  }
}

function addUtterance(speaker, text) {
  const transcript = document.getElementById('transcript');
  const empty = transcript.querySelector('.empty-room');
  if (empty) empty.remove();
  const div = document.createElement('div');
  div.className = 'utterance';
  div.innerHTML = \`<div class="speaker">\${speaker}</div><div class="text">\${text}</div>\`;
  transcript.appendChild(div);
  transcript.scrollTop = transcript.scrollHeight;
}

async function toggleMic() {
  if (micActive) {
    mediaRecorder?.stop();
    micActive = false;
    document.getElementById('mic-btn').classList.remove('active');
    document.getElementById('mic-btn').textContent = '🎙 Speak';
    document.getElementById('audio-wave').style.display = 'none';
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream);
    const chunks = [];
    mediaRecorder.ondataavailable = (e) => chunks.push(e.data);
    mediaRecorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'audio/ogg;codecs=opus' });
      const reader = new FileReader();
      reader.onload = () => {
        ws?.send(JSON.stringify({ type: 'audio', persona: selectedPersona, data: reader.result }));
      };
      reader.readAsDataURL(blob);
    };
    mediaRecorder.start();
    micActive = true;
    document.getElementById('mic-btn').classList.add('active');
    document.getElementById('mic-btn').textContent = '⏹ Stop';
    document.getElementById('audio-wave').style.display = 'flex';
  } catch (e) {
    alert('Microphone access denied: ' + e.message);
  }
}

function toggleMute() {
  muted = !muted;
  const btn = document.getElementById('mute-btn');
  btn.textContent = muted ? '🔇 Audio Off' : '🔊 Audio On';
}

function playAudio(base64Data) {
  const audio = new Audio(base64Data);
  audio.play().catch(() => {});
}

// Select Tyrion by default
selectPersona('tyrion');
</script>
</body>
</html>`;
}
