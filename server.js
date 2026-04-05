const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });
app.use(express.json({ limit: '10mb' }));
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

const users = {};
const devices = {};
const connections = {};
const trades = {};
let nextDeviceId = 1;
const ADMIN_IDS = [1];

// Device ID
app.post('/api/device', (req, res) => {
  const { existingId } = req.body;
  if (existingId && devices[existingId]) {
    return res.json({ deviceId: existingId, isAdmin: ADMIN_IDS.includes(existingId) });
  }
  const id = nextDeviceId++;
  devices[id] = { registeredAt: Date.now() };
  res.json({ deviceId: id, isAdmin: ADMIN_IDS.includes(id) });
});

// Register
app.post('/api/register', (req, res) => {
  const { username, deviceId } = req.body;
  if (!username || username.length < 2 || username.length > 20) return res.status(400).json({ error: 'Bad username' });
  if (username.replace(/[^a-zA-Z0-9_]/g, '') !== username) return res.status(400).json({ error: 'Letters/numbers/_ only' });
  if (!users[username]) users[username] = { pets: [], coins: 0, deviceId: deviceId || 0, luck: 1 };
  else if (deviceId) users[username].deviceId = deviceId;
  res.json({ success: true, isAdmin: ADMIN_IDS.includes(users[username].deviceId), deviceId: users[username].deviceId });
});

app.post('/api/sync', (req, res) => {
  const { username, pets, coins } = req.body;
  if (!users[username]) users[username] = { pets: [], coins: 0, deviceId: 0, luck: 1 };
  users[username].pets = pets || [];
  users[username].coins = coins || 0;
  res.json({ success: true });
});

app.get('/api/pets/:username', (req, res) => {
  const u = users[req.params.username];
  if (!u) return res.status(404).json({ error: 'Not found' });
  res.json({ pets: u.pets, coins: u.coins });
});

app.get('/api/online', (req, res) => res.json({ count: Object.keys(connections).length }));

// Admin endpoint
app.post('/api/admin', (req, res) => {
  const { deviceId, action, target, data } = req.body;
  if (!ADMIN_IDS.includes(deviceId)) return res.status(403).json({ error: 'Forbidden' });
  const u = target ? users[target] : null;
  switch (action) {
    case 'set_coins': if (u) { u.coins = data.amount; pushSync(target); } break;
    case 'set_luck': if (u) { u.luck = data.luck; pushSync(target); } break;
    case 'give_pet': if (u) { u.pets.push(data.pet); pushSync(target); } break;
    case 'steal_pet': {
      const from = users[data.from];
      if (from && u) {
        const idx = from.pets.findIndex(p => p.id === data.petId);
        if (idx >= 0) { const pet = from.pets.splice(idx, 1)[0]; u.pets.push(pet); pushSync(data.from); pushSync(target); }
      }
      break;
    }
    case 'sign_pet': if (u) { const p = u.pets.find(p => p.id === data.petId); if (p) { p.signedBy = data.signer; pushSync(target); } } break;
    case 'smite': if (u) { u.coins = 0; u.pets = []; pushSync(target); } break;
    case 'bless': if (u) { u.coins += (data.amount || 1e6); pushSync(target); } break;
    case 'broadcast': broadcast({ type: 'admin_msg', msg: data.message, from: data.signer }); break;
    case 'get_players': return res.json({ players: Object.keys(users).map(n => ({ username: n, deviceId: users[n].deviceId, coins: users[n].coins, petCount: users[n].pets.length, luck: users[n].luck || 1, online: !!connections[n] })) });
    case 'get_pets': if (u) return res.json({ pets: u.pets }); break;
    default: return res.status(400).json({ error: 'Unknown' });
  }
  res.json({ success: true });
});

function pushSync(username) {
  const ws = connections[username], u = users[username];
  if (ws?.readyState === 1 && u) ws.send(JSON.stringify({ type: 'force_sync', pets: u.pets, coins: u.coins, luck: u.luck || 1 }));
}

// WebSocket
wss.on('connection', ws => {
  let me = null;
  ws.on('message', raw => {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === 'identify') {
        me = msg.username; connections[me] = ws;
        const isAdmin = ADMIN_IDS.includes(users[me]?.deviceId || 0);
        ws.send(JSON.stringify({ type: 'id_ok', isAdmin, luck: users[me]?.luck || 1 }));
        broadcast({ type: 'online', count: Object.keys(connections).length });
      }
      else if (msg.type === 'trade_request') { const t = connections[msg.to]; if (t?.readyState === 1) t.send(JSON.stringify({ type: 'trade_request', from: me, tradeId: msg.tradeId })); else ws.send(JSON.stringify({ type: 'trade_error', error: 'Offline' })); }
      else if (msg.type === 'trade_accept') { const r = connections[msg.to]; if (r?.readyState === 1) { trades[msg.tradeId] = { from: msg.to, to: me, fp: [], tp: [], fc: false, tc: false }; [r, ws].forEach(c => c.send(JSON.stringify({ type: 'trade_accepted', tradeId: msg.tradeId }))); } }
      else if (msg.type === 'trade_decline') { const d = connections[msg.to]; if (d?.readyState === 1) d.send(JSON.stringify({ type: 'trade_declined' })); }
      else if (msg.type === 'trade_update') { const tr = trades[msg.tradeId]; if (!tr) return; if (me === tr.from) tr.fp = msg.pets; else tr.tp = msg.pets; const o = connections[me === tr.from ? tr.to : tr.from]; if (o?.readyState === 1) o.send(JSON.stringify({ type: 'trade_update', tradeId: msg.tradeId, fromPets: tr.fp, toPets: tr.tp })); }
      else if (msg.type === 'trade_confirm') { const tr = trades[msg.tradeId]; if (!tr) return; if (me === tr.from) tr.fc = true; else tr.tc = true; if (tr.fc && tr.tc) { const fu = users[tr.from], tu = users[tr.to]; if (fu && tu) { const fids = new Set(tr.fp.map(p => p.id)), tids = new Set(tr.tp.map(p => p.id)); fu.pets = fu.pets.filter(p => !fids.has(p.id)).concat(tr.tp); tu.pets = tu.pets.filter(p => !tids.has(p.id)).concat(tr.fp); } [connections[tr.from], connections[tr.to]].forEach(c => { if (c?.readyState === 1) c.send(JSON.stringify({ type: 'trade_complete', tradeId: msg.tradeId, fromPets: tr.fp, toPets: tr.tp })); }); delete trades[msg.tradeId]; } else { const o = connections[me === tr.from ? tr.to : tr.from]; if (o?.readyState === 1) o.send(JSON.stringify({ type: 'trade_waiting' })); } }
      else if (msg.type === 'trade_cancel') { const tr = trades[msg.tradeId]; if (tr) { const o = connections[me === tr.from ? tr.to : tr.from]; if (o?.readyState === 1) o.send(JSON.stringify({ type: 'trade_cancelled' })); delete trades[msg.tradeId]; } }
    } catch (e) {}
  });
  ws.on('close', () => { if (me) { delete connections[me]; broadcast({ type: 'online', count: Object.keys(connections).length }); } });
});

function broadcast(msg) { const d = JSON.stringify(msg); Object.values(connections).forEach(ws => { if (ws.readyState === 1) ws.send(d); }); }
server.listen(process.env.PORT || 3000, () => console.log('Pixel Pets on port ' + (process.env.PORT || 3000)));
