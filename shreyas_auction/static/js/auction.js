/* ═══════════════════════════════════════════════════
   SHREYAS AUCTION 2026 — Auction Engine
═══════════════════════════════════════════════════ */

const FLAGS = {'India':'🇮🇳','Australia':'🇦🇺','England':'🏴󠁧󠁢󠁥󠁮󠁧󠁿','South Africa':'🇿🇦','New Zealand':'🇳🇿','West Indies':'🌴','Afghanistan':'🇦🇫','Sri Lanka':'🇱🇰','Pakistan':'🇵🇰','Zimbabwe':'🇿🇼','Singapore':'🇸🇬'};
const ROLE_BG   = {bat:'#14532d',bowl:'#1e3a8a',all:'#581c87',wk:'#7f1d1d'};
const ROLE_TEXT = {bat:'#4ade80',bowl:'#60a5fa',all:'#c084fc',wk:'#f87171'};
const ROLE_LBL  = {bat:'BATTER',bowl:'BOWLER',all:'ALL-ROUNDER',wk:'WK-BATTER'};

function getStars(bp){ return bp>=175?'⭐⭐⭐⭐⭐':bp>=120?'⭐⭐⭐⭐':bp>=70?'⭐⭐⭐':bp>=40?'⭐⭐':'⭐'; }
function fmt(v){ return v!==null&&v!==undefined ? v : '—'; }

/* ── STATE ── */
let A = {
  auctionId: null,
  myTeamIdx: null, myTeamId: null,
  numHumans: 1, startPurse: 1200,
  teams: [],      // enriched team objects
  players: [],    // full player list from API
  idx: 0,         // current player index
  sold: 0, unsold: 0, lot: 1,
  bid: 0, leaderIdx: -1, prevLeaderIdx: -1,
  timerVal: 15, timerInterval: null,
  bidLogs: [], history: [],
  unsoldPool: [], isReauction: false,
  rtmPending: null,
};

/* ── SETUP ── */
let selectedTeamId = null;

function selectTeam(id, c1, c2) {
  selectedTeamId = id;
  document.querySelectorAll('.team-sel-card').forEach(c => {
    c.classList.remove('selected');
    c.style.boxShadow = '';
  });
  const el = document.getElementById('tsc-' + id);
  if (el) { el.classList.add('selected'); el.style.boxShadow = `0 0 0 3px ${c1}`; }
}

async function startAuction() {
  const name = document.getElementById('inp-name').value.trim();
  if (!name) { alert('Enter your manager name!'); return; }
  if (!selectedTeamId) { alert('Select your team!'); return; }

  A.numHumans  = parseInt(document.getElementById('inp-humans').value);
  A.startPurse = parseInt(document.getElementById('inp-purse').value);
  A.myTeamId   = selectedTeamId;

  // Fetch teams and players from Flask API
  const [teamsRes, auctRes] = await Promise.all([
    fetch('/api/teams').then(r => r.json()),
    fetch('/api/auction/start', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ purse: A.startPurse }) }).then(r => r.json())
  ]);

  A.auctionId = auctRes.auction_id;
  A.players   = auctRes.players.sort(() => Math.random() - .5);

  // Shuffle teams, put my team first
  let shuffled = [...teamsRes].sort(() => Math.random() - .5);
  A.teams = shuffled.map((t, i) => ({
    ...t, purse: A.startPurse, squad: [],
    isHuman: i < A.numHumans, isMe: t.id === selectedTeamId,
    managerName: i === 0 ? name : (i < A.numHumans ? `Player ${i+1}` : 'CPU'),
    isBidding: false, rtmUsed: false,
  }));

  const myIdx = A.teams.findIndex(t => t.id === selectedTeamId);
  if (myIdx > 0) {
    [A.teams[0], A.teams[myIdx]] = [A.teams[myIdx], A.teams[0]];
    A.teams[0].isHuman = true; A.teams[0].isMe = true; A.teams[0].managerName = name;
    if (A.numHumans > 1) { A.teams[1].isHuman = true; A.teams[1].managerName = 'Player 2'; A.teams[1].isMe = false; }
  }
  A.myTeamIdx = A.teams.findIndex(t => t.isMe);

  // Switch screens
  document.getElementById('setup-screen').style.display = 'none';
  document.getElementById('auction-room').style.display = 'grid';

  updateTopBar(); renderTeamsPanel();
  nextPlayer();
}

/* ── AUCTION CORE ── */
function myTeam() { return A.teams[A.myTeamIdx]; }

function nextPlayer() {
  clearTimer(); hideBanner();
  if (A.idx >= A.players.length) {
    if (!A.isReauction && A.unsoldPool.length > 0) { startReauction(); return; }
    showResultsScreen(); return;
  }
  if (A.teams.every(t => t.squad.length >= 25)) { showResultsScreen(); return; }

  const p = A.players[A.idx];
  A.bid = p.base_price; A.leaderIdx = -1; A.prevLeaderIdx = -1; A.bidLogs = [];

  const phases = {bat:'BATTING',bowl:'BOWLING',all:'ALL-ROUNDERS',wk:'WK-BATTERS'};
  document.getElementById('ab-phase').textContent = (A.isReauction ? '🔁 ' : '') + (phases[p.role] || 'BATTING');
  document.getElementById('footer-msg').textContent = `Lot #${A.lot}: ${p.name} — Base ₹${p.base_price/10} Cr`;

  renderPlayerCard(p);
  updateBidUI(); updateTopBar(); renderTeamsPanel();
  renderMySquad(); updateBidBtns(); updateBudgetUI(); updateBalance();
  setBidWar(false);
  startTimer(); scheduleCPU();
}

function startReauction() {
  A.isReauction = true;
  A.players = [...A.unsoldPool];
  A.unsoldPool = []; A.idx = 0;
  showPill('🔁 RE-AUCTION — Unsold players go under the hammer again!');
  setTimeout(nextPlayer, 2200);
}

function renderPlayerCard(p) {
  const flag = FLAGS[p.nationality] || '🌐';
  const rb = ROLE_BG[p.role]; const rt = ROLE_TEXT[p.role];

  const j = document.getElementById('pca-jersey');
  j.style.background = `linear-gradient(160deg,${rb},#000)`;
  j.style.border = `2px solid ${rt}44`;
  document.getElementById('pca-jstripe').style.background = rt;
  document.getElementById('pca-jnum').textContent  = p.jersey_number;
  document.getElementById('pca-jflag').textContent = flag;
  document.getElementById('pca-flag').textContent  = flag;
  document.getElementById('pca-nat').textContent   = p.nationality;
  document.getElementById('pca-name').textContent  = p.name;

  const rb2 = document.getElementById('pca-role');
  rb2.textContent = ROLE_LBL[p.role]; rb2.className = `role-badge role-${p.role}`;

  document.getElementById('pca-stars').textContent = getStars(p.base_price);

  // Stats
  if (p.role === 'bat' || p.role === 'wk') {
    set3stats(['Matches','Runs','Strike Rate'], [fmt(p.ipl_matches), fmt(p.ipl_runs), p.strike_rate ? p.strike_rate.toFixed(1) : '—']);
  } else if (p.role === 'bowl') {
    set3stats(['Matches','Wickets','Economy'], [fmt(p.ipl_matches), fmt(p.ipl_wickets), p.economy ? p.economy.toFixed(2) : '—']);
  } else {
    set3stats(['Matches','Runs','Wickets'], [fmt(p.ipl_matches), fmt(p.ipl_runs), fmt(p.ipl_wickets)]);
  }
  document.getElementById('pca-base').textContent = `₹${p.base_price/10} Cr`;
}
function set3stats(lbls, vals) {
  ['1','2','3'].forEach((n,i) => {
    document.getElementById(`ps${n}`).textContent = vals[i];
    document.getElementById(`pl${n}`).textContent = lbls[i];
  });
}

/* ── TIMER ── */
function startTimer() {
  A.timerVal = 15; updateTimerUI();
  A.timerInterval = setInterval(() => {
    A.timerVal--;
    updateTimerUI();
    if (A.timerVal <= 0) { clearTimer(); resolvePlayer(); }
  }, 1000);
}
function updateTimerUI() {
  const pct = (A.timerVal / 15) * 100;
  const fill = document.getElementById('timer-fill');
  fill.style.width = pct + '%';
  fill.style.background = A.timerVal <= 5
    ? 'linear-gradient(90deg,#e63946,#ff6b6b)'
    : A.timerVal <= 10
    ? 'linear-gradient(90deg,#FFD700,#FFA500)'
    : 'linear-gradient(90deg,#00f5a0,#FFD700)';
  document.getElementById('timer-num').textContent = A.timerVal;
}
function clearTimer() { if (A.timerInterval) { clearInterval(A.timerInterval); A.timerInterval = null; } }

/* ── CPU BIDDING ── */
function scheduleCPU() {
  A.teams.forEach((team, idx) => {
    if (team.isHuman) return;
    const bids = Math.floor(Math.random() * 3) + 1;
    for (let b = 0; b < bids; b++) {
      setTimeout(() => { if (A.timerVal > 0) tryCPU(idx); }, 1500 + Math.random() * 10500);
    }
  });
}
function tryCPU(idx) {
  const team = A.teams[idx];
  if (!team || team.isHuman || team.squad.length >= 25 || A.leaderIdx === idx) return;
  const p = A.players[A.idx];
  const raise = [5, 10, 15, 25][Math.floor(Math.random() * 4)];
  const nb = A.bid + raise;
  if (nb > team.purse * 0.6 || nb > p.base_price * 4 || Math.random() < 0.3) return;
  A.prevLeaderIdx = A.leaderIdx;
  A.bid = nb; A.leaderIdx = idx; team.isBidding = true;
  updateBidUI();
  addLog(`${team.short_name} bid ₹${nb/10} Cr`, 'cpu');
  A.timerVal = 15; updateTimerUI();
  setBidWar(A.prevLeaderIdx >= 0 && A.prevLeaderIdx !== idx);
  renderTeamsPanel();
  setTimeout(() => { team.isBidding = false; renderTeamsPanel(); }, 900);
}

/* ── HUMAN BIDDING ── */
function placeBid(extra) {
  const mt = myTeam();
  if (!mt || mt.squad.length >= 25) { addLog('Squad full!', 'warn'); return; }
  const raise = extra || 5;
  const nb = A.bid + raise;
  if (nb > mt.purse) { addLog('❌ Not enough purse!', 'warn'); return; }
  A.prevLeaderIdx = A.leaderIdx;
  A.bid = nb; A.leaderIdx = A.myTeamIdx;
  updateBidUI(); addLog(`YOU bid ₹${nb/10} Cr`, 'mine');
  A.timerVal = 15; updateTimerUI();
  setBidWar(A.prevLeaderIdx >= 0 && A.prevLeaderIdx !== A.leaderIdx);
  renderTeamsPanel(); updateBidBtns();
  const amtEl = document.getElementById('bid-amt');
  amtEl.classList.add('bump'); setTimeout(() => amtEl.classList.remove('bump'), 200);
}

/* ── RTM ── */
function useRTM() {
  const mt = myTeam();
  if (!mt || mt.rtmUsed || A.leaderIdx < 0 || A.leaderIdx === A.myTeamIdx) return;
  const p = A.players[A.idx];
  document.getElementById('rtm-sub').textContent = `Match the winning bid to claim ${p.name} for your squad.`;
  document.getElementById('rtm-price').textContent = `Winning bid: ₹${A.bid/10} Cr`;
  A.rtmPending = { player: p, price: A.bid, winnerIdx: A.leaderIdx };
  document.getElementById('rtm-overlay').style.display = 'flex';
  clearTimer();
}
function confirmRTM(use) {
  document.getElementById('rtm-overlay').style.display = 'none';
  if (!use) { startTimer(); return; }
  const mt = myTeam();
  if (A.rtmPending && mt) {
    if (A.rtmPending.price > mt.purse) { addLog('❌ Not enough purse for RTM!', 'warn'); startTimer(); return; }
    const p = A.rtmPending.player;
    mt.purse -= A.rtmPending.price;
    mt.squad.push({ ...p, paid: A.rtmPending.price });
    mt.rtmUsed = true;
    A.sold++;
    A.history.push({ lot: A.lot, player: p, sold: true, price: A.rtmPending.price, team: mt, rtm: true });
    document.getElementById('btn-rtm').disabled = true;
    document.getElementById('btn-rtm').textContent = 'USED';
    document.getElementById('rtm-desc').textContent = 'RTM card used';
    addLog(`🔄 RTM! YOU claimed ${p.name} at ₹${A.rtmPending.price/10} Cr`, 'rtm');
    A.idx++; A.lot++;
    updateTopBar(); renderTeamsPanel(); renderMySquad(); updateBudgetUI(); updateBalance();

    // Save to DB
    fetch('/api/auction/sold', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ auction_id: A.auctionId, player_id: p.id, team_id: mt.id, price: A.rtmPending.price, lot: A.lot-1 })
    });
    showBanner(true, p, mt, A.rtmPending.price, 'RTM!');
  }
}

/* ── RESOLVE ── */
function resolvePlayer() {
  const p = A.players[A.idx];
  if (A.leaderIdx < 0) {
    A.unsold++;
    if (!A.isReauction) A.unsoldPool.push(p);
    A.history.push({ lot: A.lot, player: p, sold: false, price: 0, team: null, rtm: false });
    showBanner(false, p, null, 0);
  } else {
    const w = A.teams[A.leaderIdx];
    w.purse -= A.bid;
    w.squad.push({ ...p, paid: A.bid });
    A.sold++;
    A.history.push({ lot: A.lot, player: p, sold: true, price: A.bid, team: w, rtm: false });
    // Persist to SQLite
    fetch('/api/auction/sold', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ auction_id: A.auctionId, player_id: p.id, team_id: w.id, price: A.bid, lot: A.lot })
    });
    showBanner(true, p, w, A.bid);
  }
  A.idx++; A.lot++;
}

/* ── BANNERS / UI ── */
function showBanner(sold, player, team, price, label) {
  const box = document.getElementById('banner-modal');
  box.className = 'modal ' + (sold ? 'sold' : 'unsold');
  document.getElementById('bm-word').textContent   = label || (sold ? 'SOLD!' : 'UNSOLD');
  document.getElementById('bm-player').textContent = player.name;
  const logo = document.getElementById('bm-logo');
  if (sold && team) {
    logo.style.cssText = `display:flex;background:${team.bg_gradient};color:${team.text_color};border:2px solid ${team.secondary_color};font-family:'Bebas Neue';font-size:1rem;`;
    logo.textContent = team.short_name;
    document.getElementById('bm-team').textContent  = `→ ${team.name}`;
    document.getElementById('bm-price').textContent = `₹${price/10} Cr`;
  } else {
    logo.style.display = 'none';
    document.getElementById('bm-team').textContent  = A.isReauction ? 'Final pass — no bids' : 'Added to re-auction pool';
    document.getElementById('bm-price').textContent = '';
  }
  document.getElementById('banner-overlay').style.display = 'flex';
  setTimeout(() => {
    hideBanner();
    updateTopBar(); renderTeamsPanel(); renderMySquad(); updateBudgetUI(); updateBalance();
    nextPlayer();
  }, 2600);
}
function hideBanner() { document.getElementById('banner-overlay').style.display = 'none'; }

function updateBidUI() {
  document.getElementById('bid-amt').textContent  = `₹${A.bid/10} Cr`;
  const ldr = A.leaderIdx >= 0 ? A.teams[A.leaderIdx] : null;
  document.getElementById('bid-ldr').textContent  = ldr ? ldr.short_name : '— No bids yet —';
  const mt = myTeam();
  document.getElementById('my-purse').textContent = `₹${mt.purse/10}Cr`;
  document.getElementById('squad-cnt').textContent = `${mt.squad.length}/25`;
  const btnRtm = document.getElementById('btn-rtm');
  if (!mt.rtmUsed && A.leaderIdx >= 0 && A.leaderIdx !== A.myTeamIdx) btnRtm.disabled = false;
  else if (!mt.rtmUsed) btnRtm.disabled = true;
}
function updateBidBtns() {
  const dis = myTeam().squad.length >= 25;
  ['bb5','bb10','bb25','bb0'].forEach(id => { document.getElementById(id).disabled = dis; });
}
function setBidWar(on) {
  document.getElementById('bwar-fill').style.display = on ? 'block' : 'none';
  document.getElementById('bwar-lbl').style.display  = on ? 'block' : 'none';
}
function addLog(msg, cls) {
  A.bidLogs.push({ msg, cls });
  if (A.bidLogs.length > 12) A.bidLogs.shift();
  const log = document.getElementById('bid-log');
  log.innerHTML = A.bidLogs.map(l => `<div class="blog-${l.cls}">${l.msg}</div>`).join('');
  log.scrollTop = log.scrollHeight;
}
function updateTopBar() {
  document.getElementById('ab-sold').textContent   = A.sold;
  document.getElementById('ab-unsold').textContent = A.unsold;
  document.getElementById('ab-left').textContent   = A.players.length - A.idx;
  document.getElementById('ab-lot').textContent    = A.lot;
}
function updateBudgetUI() {
  const mt = myTeam();
  const spent = A.startPurse - mt.purse;
  const pct = Math.round((spent / A.startPurse) * 100);
  const fill = document.getElementById('bbw-fill');
  fill.style.width = pct + '%';
  fill.style.background = pct < 60 ? 'linear-gradient(90deg,#00f5a0,#00d4aa)' : pct < 80 ? 'linear-gradient(90deg,#FFD700,#FFA500)' : 'linear-gradient(90deg,#e63946,#ff6b6b)';
  document.getElementById('bbw-spent').textContent = `₹${spent/10}Cr`;
  document.getElementById('bbw-left').textContent  = `₹${mt.purse/10}Cr`;
  const warn = document.getElementById('budget-warn');
  if (mt.purse / A.startPurse < 0.25 && mt.purse > 0) {
    warn.style.display = 'flex';
    document.getElementById('warn-left').textContent = `₹${mt.purse/10}Cr left`;
  } else { warn.style.display = 'none'; }
}
function updateBalance() {
  const mt = myTeam();
  const cnt = {bat:0,bowl:0,all:0,wk:0};
  mt.squad.forEach(p => cnt[p.role] = (cnt[p.role]||0)+1);
  const tgt = {bat:8,bowl:7,all:6,wk:2};
  ['bat','bowl','all','wk'].forEach(r => {
    const pct = Math.min((cnt[r]/tgt[r])*100, 100);
    document.getElementById('bal-'+r).style.width = pct+'%';
    document.getElementById('bc-'+r).textContent  = `${cnt[r]}/${tgt[r]}`;
  });
  const needs = [];
  if (cnt.bat < 4)  needs.push(`${4-cnt.bat} BAT`);
  if (cnt.bowl < 4) needs.push(`${4-cnt.bowl} BWL`);
  if (cnt.wk < 1)   needs.push('1 WK');
  document.getElementById('bal-need').textContent = needs.length ? '⚠ Need: ' + needs.join(', ') : '';
}

function renderTeamsPanel() {
  document.getElementById('teams-panel').innerHTML = A.teams.map(t => {
    const spent = A.startPurse - t.purse;
    const pct   = Math.round((spent / A.startPurse) * 100);
    const barC  = pct < 60 ? '#00f5a0' : pct < 80 ? '#FFD700' : '#e63946';
    return `<div class="team-row-panel ${t.isMe?'is-me':''} ${t.isBidding?'bidding':''}">
      <div class="trp-top">
        <div class="trp-logo" style="background:${t.bg_gradient};color:${t.text_color};border:1px solid ${t.secondary_color}55;">${t.short_name}</div>
        <div class="trp-info">
          <div class="trp-name" style="color:${t.text_color}">${t.short_name}${t.isMe?' 👑':''}${t.rtmUsed?' 🔄':''}</div>
          <div class="trp-meta">${t.squad.length}/25 · ${t.isHuman?'Human':'CPU'}</div>
        </div>
        <div class="trp-purse">₹${t.purse/10}Cr</div>
      </div>
      <div class="trp-bar"><div class="trp-fill" style="width:${pct}%;background:${barC}"></div></div>
    </div>`;
  }).join('');
}

function renderMySquad() {
  const mt = myTeam();
  document.getElementById('my-team-lbl').textContent = mt.short_name;
  const list = document.getElementById('squad-mini-list');
  if (!mt.squad.length) { list.innerHTML = '<div style="color:var(--muted);font-size:.82rem;padding:.4rem;text-align:center">No players yet</div>'; return; }
  list.innerHTML = mt.squad.map(p => `
    <div class="squad-mini-item">
      <span>${FLAGS[p.nationality]||'🌐'}</span>
      <span class="role-badge role-${p.role}" style="font-size:.54rem;">${p.role.toUpperCase()}</span>
      <span style="font-size:.68rem;color:var(--muted)">#${p.jersey_number}</span>
      <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.76rem">${p.name}</span>
      <span class="smi-price">₹${p.paid/10}Cr</span>
    </div>`).join('');
}

/* ── HISTORY MODAL ── */
function showHistoryModal() {
  const list = document.getElementById('hist-list');
  if (!A.history.length) {
    list.innerHTML = '<p style="color:var(--muted);padding:1rem;text-align:center">No history yet.</p>';
  } else {
    list.innerHTML = A.history.map(e => `
      <div style="display:flex;align-items:center;gap:.65rem;padding:.55rem .5rem;border-bottom:1px solid var(--border);font-size:.82rem;">
        <span style="font-family:'Orbitron';font-size:.65rem;color:var(--muted);min-width:38px">#${e.lot}</span>
        <span>${FLAGS[e.player.nationality]||'🌐'}</span>
        <span class="role-badge role-${e.player.role}" style="font-size:.58rem">${e.player.role.toUpperCase()}</span>
        <span style="flex:1;font-weight:600">${e.player.name} <span style="font-size:.65rem">${getStars(e.player.base_price)}</span></span>
        ${e.sold
          ? `<span style="font-family:'Bebas Neue';font-size:.82rem;background:${e.team.primary_color}33;color:${e.team.primary_color};padding:.1rem .4rem;border-radius:.2rem">${e.team.short_name}${e.rtm?' 🔄':''}</span>
             <span style="font-family:'Orbitron';font-size:.72rem;color:var(--gold)">₹${e.price/10}Cr</span>`
          : `<span style="color:var(--red);font-size:.75rem">UNSOLD</span>`}
      </div>`).join('');
  }
  document.getElementById('hist-overlay').style.display = 'flex';
}
function closeHistory() { document.getElementById('hist-overlay').style.display = 'none'; }

/* ── RESULTS ── */
function showResultsScreen() {
  clearTimer(); hideBanner();
  document.getElementById('auction-room').style.display = 'none';
  document.getElementById('results-screen').style.display = 'block';

  document.getElementById('results-grid').innerHTML = A.teams.map(t => {
    const spent = A.startPurse - t.purse;
    return `<div style="background:var(--card);border:${t.isMe?'2px solid '+t.secondary_color:'1px solid var(--border)'};border-radius:1rem;overflow:hidden;">
      <div style="padding:.85rem 1rem;display:flex;align-items:center;gap:.65rem;background:${t.bg_gradient};border-bottom:1px solid var(--border);">
        <div style="width:40px;height:40px;border-radius:50%;background:rgba(0,0,0,.3);color:${t.text_color};border:2px solid ${t.secondary_color};display:flex;align-items:center;justify-content:center;font-family:'Bebas Neue';font-size:.85rem;flex-shrink:0">${t.short_name}</div>
        <div>
          <div style="font-family:'Bebas Neue';font-size:1.3rem;color:${t.text_color}">${t.short_name} ${t.isMe?'<span style="font-size:.6rem;background:var(--gold);color:#000;padding:.1rem .3rem;border-radius:.15rem;">YOU</span>':''}${t.rtmUsed?' 🔄':''}</div>
          <div style="font-size:.7rem;color:${t.text_color};opacity:.75">${t.squad.length} players · Spent ₹${spent/10}Cr · Left ₹${t.purse/10}Cr</div>
        </div>
      </div>
      <div style="padding:.5rem .8rem;max-height:200px;overflow-y:auto;">
        ${t.squad.length === 0
          ? '<div style="color:var(--muted);font-size:.82rem;padding:.8rem;text-align:center">No players acquired</div>'
          : t.squad.map(p => `
            <div style="display:flex;align-items:center;gap:.38rem;padding:.26rem 0;border-bottom:1px solid var(--border);font-size:.78rem;">
              <span>${FLAGS[p.nationality]||'🌐'}</span>
              <span class="role-badge role-${p.role}" style="font-size:.56rem">${p.role.toUpperCase()}</span>
              <span style="font-size:.65rem;color:var(--muted)">#${p.jersey_number}</span>
              <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.name}</span>
              <span style="font-size:.65rem">${getStars(p.base_price)}</span>
              <span style="font-family:'Orbitron';font-size:.7rem;color:var(--gold)">₹${p.paid/10}Cr</span>
            </div>`).join('')}
      </div>
    </div>`;
  }).join('');
}

/* ── UTILS ── */
function showPill(msg) {
  const p = document.createElement('div');
  p.className = 'notify-pill'; p.textContent = msg;
  document.body.appendChild(p);
  setTimeout(() => p.remove(), 3200);
}
