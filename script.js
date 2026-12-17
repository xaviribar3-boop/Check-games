/* ============================================================
   CHECK GAMES — made by daroum xavi
   A Whot/Uno-style shedding card game with elimination rounds.
   ============================================================ */
 
/* ---------- Static data ---------- */
const SUITS = {
  hearts:   { symbol:'♥', name:'Coeur Rouge',  color:'red'  },
  diamonds: { symbol:'♦', name:'Biscuit',      color:'red'  },
  clubs:    { symbol:'♣', name:'Arachide',     color:'black'},
  spades:   { symbol:'♠', name:'Makabo Noire', color:'black'}
};
const RANKS = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
 
function cardValue(c){
  if(c.rank==='JOKER') return 40;
  if(c.rank==='J') return 20;
  if(c.rank==='A') return 20;
  if(c.rank==='K') return 2;
  if(c.rank==='Q') return 3;
  return parseInt(c.rank,10);
}
 
let CARD_UID = 1;
function buildDeck(){
  const deck = [];
  for(const suit of Object.keys(SUITS)){
    for(const rank of RANKS){
      deck.push({id:'c'+(CARD_UID++), suit, rank, color:SUITS[suit].color});
    }
  }
  deck.push({id:'c'+(CARD_UID++), suit:null, rank:'JOKER', color:'red',   jokerVariant:'red'});
  deck.push({id:'c'+(CARD_UID++), suit:null, rank:'JOKER', color:'black', jokerVariant:'black'});
  return deck;
}
function shuffle(arr){
  for(let i=arr.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [arr[i],arr[j]]=[arr[j],arr[i]];
  }
  return arr;
}
function cardLabel(c){
  if(c.rank==='JOKER') return 'Joker';
  return `${c.rank} of ${SUITS[c.suit].name}`;
}
 
/* ---------- Trophy persistence ---------- */
function loadTrophies(){
  try{ return JSON.parse(localStorage.getItem('checkgames_trophies')||'{}'); }catch(e){ return {}; }
}
function saveTrophyFor(name, count){
  const t = loadTrophies();
  t[name] = count;
  localStorage.setItem('checkgames_trophies', JSON.stringify(t));
}
 
/* ---------- Global state ---------- */
const state = {
  mode:null,            // 'bots' | 'local'
  players:[],           // {id,name,isBot,hand:[],trophies:0,eliminated:false}
  roundOrder:[],         // array of player ids still active THIS round
  turnPtr:0,
  deck:[],
  discard:[],
  activeSuit:null,
  pendingPick:0,
  pendingAttackKind:null, // 'seven' | 'joker'
  pendingSuit:null,
  freePlayNext:false,
  roundNumber:1,
  isFinal:false,
  selected:[],
  log:[],
  lastHumanShown:null,
};
 
function byId(id){ return state.players.find(p=>p.id===id); }
function activePlayer(){ return byId(state.roundOrder[state.turnPtr]); }
 
/* ---------- Logging ---------- */
function addLog(msg, highlight){
  state.log.unshift({msg, highlight});
  if(state.log.length>60) state.log.pop();
  renderLog();
}
 
/* ============================================================
   SCREEN NAVIGATION
   ============================================================ */
function showScreen(id){
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}
 
document.getElementById('btn-vs-bots').onclick=()=>openSetup('bots');
document.getElementById('btn-local-mp').onclick=()=>openSetup('local');
document.getElementById('btn-rules').onclick=()=>showScreen('screen-rules');
document.getElementById('btn-rules-back').onclick=()=>showScreen('screen-start');
document.getElementById('btn-setup-back').onclick=()=>showScreen('screen-start');
document.getElementById('btn-quit').onclick=()=>{ if(confirm('Quit to main menu?')){ clearTurnTimer(); showScreen('screen-start'); } };
 
/* ============================================================
   SETUP SCREEN
   ============================================================ */
let setupCount = 3;
function openSetup(mode){
  state.mode = mode;
  document.getElementById('setup-title').textContent = mode==='bots' ? 'Play vs Bots' : 'Local Multiplayer';
  setupCount = mode==='bots' ? 3 : 2;
  document.getElementById('players-count').textContent = setupCount;
  renderPlayerSlots();
  showScreen('screen-setup');
}
document.getElementById('players-minus').onclick=()=>{
  if(setupCount>2){ setupCount--; document.getElementById('players-count').textContent=setupCount; renderPlayerSlots(); }
};
document.getElementById('players-plus').onclick=()=>{
  if(setupCount<5){ setupCount++; document.getElementById('players-count').textContent=setupCount; renderPlayerSlots(); }
};
 
function renderPlayerSlots(){
  const wrap = document.getElementById('player-slots');
  wrap.innerHTML='';
  const trophies = loadTrophies();
  for(let i=0;i<setupCount;i++){
    const div = document.createElement('div');
    div.className='player-slot';
    const isBotDefault = state.mode==='bots' ? (i>0) : false;
    const defaultName = isBotDefault ? `Bot ${i}` : `Player ${i+1}`;
    div.innerHTML = `
      <span class="slot-badge">${i+1}</span>
      <input type="text" maxlength="14" value="${defaultName}" data-idx="${i}" class="slot-name"/>
      <select class="slot-type" data-idx="${i}">
        <option value="human" ${!isBotDefault?'selected':''}>Human</option>
        <option value="bot" ${isBotDefault?'selected':''}>Bot</option>
      </select>
    `;
    wrap.appendChild(div);
  }
  if(state.mode==='bots'){
    // lock slot 0 to human
    const firstInput = wrap.querySelector('.slot-name[data-idx="0"]');
    const firstSelect = wrap.querySelector('.slot-type[data-idx="0"]');
    firstInput.value = 'You';
    firstSelect.value = 'human';
    firstSelect.disabled = true;
  }
}
 
document.getElementById('btn-setup-start').onclick=()=>{
  const names = [...document.querySelectorAll('.slot-name')];
  const types = [...document.querySelectorAll('.slot-type')];
  const trophies = loadTrophies();
  const players = names.map((inp,i)=>{
    const name = inp.value.trim() || `Player ${i+1}`;
    const isBot = types[i].value==='bot';
    return {
      id:'p'+i, name, isBot,
      hand:[], eliminated:false,
      trophies: trophies[name] || 0,
    };
  });
  startMatch(players);
};
 
/* ============================================================
   MATCH / ROUND LIFECYCLE
   ============================================================ */
function startMatch(players){
  state.players = players;
  state.roundNumber = 1;
  state.isFinal = players.length===2;
  showScreen('screen-game');
  startRound();
}
 
function startRound(){
  state.deck = shuffle(buildDeck());
  state.discard = [];
  state.pendingPick = 0;
  state.pendingAttackKind = null;
  state.pendingSuit = null;
  state.freePlayNext = false;
  state.selected = [];
 
  const active = state.players.filter(p=>!p.eliminated);
  active.forEach(p=> p.hand = []);
 
  const dealCount = state.isFinal ? 10 : 8;
  for(let r=0;r<dealCount;r++){
    for(const p of active){ p.hand.push(state.deck.pop()); }
  }
 
  // flip a safe starting discard card (avoid J, A, 2, 7, JOKER as the very first card)
  let firstCard = state.deck.pop();
  const isSafe = c => !['J','A','2','7','JOKER'].includes(c.rank);
  while(!isSafe(firstCard) && state.deck.length>0){
    state.deck.unshift(firstCard);
    firstCard = state.deck.pop();
  }
  state.discard.push(firstCard);
  state.activeSuit = firstCard.suit;
 
  state.roundOrder = active.map(p=>p.id);
  // rotate starting player each round for fairness
  const startIdx = (state.roundNumber-1) % state.roundOrder.length;
  state.roundOrder = state.roundOrder.slice(startIdx).concat(state.roundOrder.slice(0,startIdx));
  state.turnPtr = 0;
 
  addLog(`— Round ${state.roundNumber}${state.isFinal?' (FINAL)':''} begins, ${dealCount} cards each —`);
  renderAll();
  beginTurn();
}
 
/* ============================================================
   TURN ENGINE
   ============================================================ */
function beginTurn(){
  renderAll();
  const p = activePlayer();
  if(!p) return;
  clearTurnTimer();
  if(p.isBot){
    document.getElementById('hand-owner').textContent = `${p.name} is thinking…`;
    setTimeout(botTakeTurn, 700 + Math.random()*500);
  } else {
    if(state.mode==='local' && state.lastHumanShown!==p.id){
      showPassScreen(p);
    } else {
      state.lastHumanShown = p.id;
      document.getElementById('hand-owner').textContent = `${p.name}'s hand`;
      startTurnTimer();
    }
  }
}
 
/* ---- 11-second turn timer: no play in time = forced "correction card" + turn passes ---- */
const TURN_SECONDS = 24;
let turnInterval = null;
let turnSecondsLeft = TURN_SECONDS;
 
function clearTurnTimer(){
  if(turnInterval){ clearInterval(turnInterval); turnInterval=null; }
  const el = document.getElementById('turn-timer');
  el.textContent='';
  el.classList.remove('timer-critical');
}
function startTurnTimer(){
  clearTurnTimer();
  turnSecondsLeft = TURN_SECONDS;
  renderTimer();
  turnInterval = setInterval(()=>{
    turnSecondsLeft--;
    renderTimer();
    if(turnSecondsLeft<=0){
      clearTurnTimer();
      handleTurnTimeout();
    }
  },1000);
}
function renderTimer(){
  const el = document.getElementById('turn-timer');
  if(!el) return;
  el.textContent = turnSecondsLeft+'s';
  el.classList.toggle('timer-critical', turnSecondsLeft<=5);
}
function handleTurnTimeout(){
  const player = activePlayer();
  if(!player) return;
  drawForced(player,1);
  addLog(`⏱ ${player.name} ran out of time and receives a correction card.`);
  advanceTurn(1);
  renderAll();
  beginTurn();
}
 
function showPassScreen(p){
  document.getElementById('pass-name').textContent = p.name;
  document.getElementById('modal-pass').classList.remove('hidden');
  document.getElementById('btn-pass-ready').onclick = ()=>{
    document.getElementById('modal-pass').classList.add('hidden');
    state.lastHumanShown = p.id;
    document.getElementById('hand-owner').textContent = `${p.name}'s hand`;
    renderAll();
    startTurnTimer();
  };
}
 
function topCard(){ return state.discard[state.discard.length-1]; }
 
function advanceTurn(steps=1){
  if(state.roundOrder.length===0) return;
  state.turnPtr = (state.turnPtr + steps) % state.roundOrder.length;
}
 
function removeFromRoundOrder(playerId){
  const idx = state.roundOrder.indexOf(playerId);
  if(idx===-1) return;
  state.roundOrder.splice(idx,1);
  if(idx < state.turnPtr || (idx===state.turnPtr)) {
    if(state.turnPtr>=state.roundOrder.length) state.turnPtr = 0;
  }
}
 
/* ---- playability ---- */
/* Joker must match the color of the current card in play (red joker on red suits, black joker on black suits) */
function requiredJokerColor(){
  return state.activeSuit ? SUITS[state.activeSuit].color : null;
}
function jokerColorOk(card){
  if(card.rank!=='JOKER') return true;
  const req = requiredJokerColor();
  return !req || card.jokerVariant===req;
}
 
function isNormalPlayable(card){
  if(card.rank==='J' || card.rank==='2') return true;
  if(card.rank==='JOKER') return jokerColorOk(card);
  if(card.rank==='A') return card.suit===state.activeSuit;
  const top = topCard();
  return card.suit===state.activeSuit || card.rank===top.rank;
}
 
function legalPlaysFor(hand){
  // returns list of card ids that could legally START a play right now
  if(state.pendingSuit){
    return hand.filter(c=> c.suit===state.pendingSuit || c.rank==='J').map(c=>c.id);
  }
  if(state.pendingPick>0){
    return hand.filter(c=> c.rank==='7' || (c.rank==='JOKER' && jokerColorOk(c)) || c.rank==='J').map(c=>c.id);
  }
  if(state.freePlayNext){
    return hand.map(c=>c.id); // anything goes
  }
  return hand.filter(isNormalPlayable).map(c=>c.id);
}
 
/* ---- executing a play: cards[] must be same rank (validated by caller) ---- */
function resolvePlay(player, cards){
  clearTurnTimer();
  // the free-play grant (from a J-block or a 2-up) is valid for exactly one turn —
  // this is that turn, so consume it now.
  state.freePlayNext = false;
 
  // remove from hand
  cards.forEach(c=>{
    const i = player.hand.findIndex(h=>h.id===c.id);
    if(i>-1) player.hand.splice(i,1);
  });
  cards.forEach(c=> state.discard.push(c));
  const last = cards[cards.length-1];
 
  const wasBlock = state.pendingPick>0 && (last.rank==='J');
 
  // clear suit-demand if satisfied by a matching-suit card OR by J re-command
  if(state.pendingSuit && last.rank!=='J'){
    state.pendingSuit = null;
  }
 
  if(last.suit) state.activeSuit = last.suit; // Joker/J keep prior suit unless J re-commands below
 
  let logMsg = `${player.name} played ${cards.length>1? cards.length+' × '+last.rank : cardLabel(last)}`;
  let skipSteps = 1;
 
  // ----- effect resolution -----
  if(last.rank==='7'){
    state.pendingPick += 2; // flat per play (per user's rule)
    state.pendingAttackKind='seven';
    logMsg += ` — next player must pick 2!`;
  } else if(last.rank==='JOKER'){
    state.pendingPick += 4;
    state.pendingAttackKind='joker';
    logMsg += ` — next player must pick 4!`;
  } else if(last.rank==='J'){
    if(wasBlock){
      state.pendingPick = 0;
      state.pendingAttackKind = null;
      state.pendingSuit = null;
      state.freePlayNext = true;
      logMsg += ` — blocked the attack! Next player may play anything.`;
    } else if(player.isBot){
      const chosen = chooseSuitCommand(player);
      state.pendingSuit = chosen;
      logMsg += ` and commands ${SUITS[chosen].symbol} ${SUITS[chosen].name}!`;
    } else {
      pendingJContext = {player, logMsgBase: logMsg};
      document.getElementById('modal-suit-choice').classList.remove('hidden');
      renderAll();
      return; // wait for the human's suit choice; flow continues in applyJSuitChoice
    }
  } else if(last.rank==='A'){
    const numAces = cards.filter(c=>c.rank==='A').length;
    skipSteps = 1 + numAces;
    logMsg += ` — skips ${numAces} player${numAces>1?'s':''}!`;
  } else if(last.rank==='2'){
    if(player.isBot){
      const up = botChooseTwoUp(player);
      state.freePlayNext = up;
      logMsg += up ? ' — played UP, next player plays anything!' : ' — played under, normal rules continue.';
    } else {
      pendingTwoContext = {player, cards, logMsgBase: logMsg};
      document.getElementById('modal-two-choice').classList.remove('hidden');
      renderAll();
      return; // wait for the human's up/under choice; flow continues in applyTwoChoice
    }
  }
 
  addLog(logMsg);
  finishOrAdvance(player, skipSteps);
}
 
let pendingTwoContext = null;
let pendingJContext = null;
function applyJSuitChoice(suit){
  const ctx = pendingJContext;
  if(!ctx) return;
  state.pendingSuit = suit;
  document.getElementById('modal-suit-choice').classList.add('hidden');
  addLog(ctx.logMsgBase + ` and commands ${SUITS[suit].symbol} ${SUITS[suit].name}!`);
  pendingJContext = null;
  finishOrAdvance(ctx.player, 1);
}
function applyTwoChoice(up){
  state.freePlayNext = !!up;
  const ctx = pendingTwoContext;
  document.getElementById('modal-two-choice').classList.add('hidden');
  addLog(ctx.logMsgBase + (up? ' — played UP, next player plays anything!' : ' — played under, normal rules continue.'));
  pendingTwoContext = null;
  finishOrAdvance(ctx.player, 1);
}
document.getElementById('two-under').onclick=()=>applyTwoChoice(false);
document.getElementById('two-up').onclick=()=>applyTwoChoice(true);
 
function chooseSuitCommand(player){
  // pick the suit the player holds the most of (helps bots & offers sensible default for humans if needed)
  const counts = {hearts:0,diamonds:0,clubs:0,spades:0};
  player.hand.forEach(c=>{ if(c.suit) counts[c.suit]++; });
  let best='hearts', bestN=-1;
  for(const s of Object.keys(counts)){ if(counts[s]>bestN){ best=s; bestN=counts[s]; } }
  return best;
}
function botChooseTwoUp(player){
  // bots go "up" (free play) if their remaining hand is weak/thin, to open options; else "under"
  return player.hand.length<=3;
}
 
function finishOrAdvance(player, steps){
  if(player.hand.length===0){
    endRound(player);
    return;
  }
  advanceTurn(steps);
  renderAll();
  beginTurn();
}
 
function drawForced(player, n){
  const drawn=[];
  for(let i=0;i<n;i++){
    if(state.deck.length===0) reshuffleFromDiscard();
    if(state.deck.length===0) break;
    drawn.push(state.deck.pop());
  }
  player.hand.push(...drawn);
  return drawn.length;
}
 
function reshuffleFromDiscard(){
  if(state.discard.length<=1) return;
  const top = state.discard.pop();
  state.deck = shuffle(state.discard);
  state.discard = [top];
}
 
/* human draw button (also used to resolve pendingPick / pendingSuit forced draws) */
document.getElementById('btn-draw').onclick=()=>{
  const player = activePlayer();
  if(!player || player.isBot) return;
  handleDrawAction(player);
};
 
function handleDrawAction(player){
  clearTurnTimer();
  state.freePlayNext = false;
  if(state.pendingPick>0){
    const n = state.pendingPick;
    drawForced(player, n);
    addLog(`${player.name} picks up ${n} cards.`);
    state.pendingPick=0; state.pendingAttackKind=null;
    advanceTurn(1);
    renderAll(); beginTurn();
    return;
  }
  if(state.pendingSuit){
    drawForced(player,1);
    addLog(`${player.name} doesn't have ${SUITS[state.pendingSuit].name} and picks up 1.`);
    advanceTurn(1);
    renderAll(); beginTurn();
    return;
  }
  // normal: no valid play, draw 1 and pass
  drawForced(player,1);
  addLog(`${player.name} draws a card.`);
  advanceTurn(1);
  renderAll(); beginTurn();
}
 
/* ============================================================
   ROUND END + ELIMINATION
   ============================================================ */
function endRound(winner){
  const check = state.lastPlayCount>1;
  addLog(`🎉 ${winner.name} played their last card${state.lastPlayCount>1?'s':''} — ${state.lastPlayCount>1?'CHECK GAME!':'GAME!'}`, true);
 
  const others = state.players.filter(p=>!p.eliminated && p.id!==winner.id);
  const totals = others.map(p=>({
    p, total: p.hand.reduce((s,c)=>s+cardValue(c),0)
  }));
 
  let bodyHtml = `<div class="row"><b>${winner.name}</b><span>Winner of round ${state.roundNumber} 🎉</span></div>`;
 
  if(state.isFinal){
    winner.trophies = (winner.trophies||0)+1;
    saveTrophyFor(winner.name, winner.trophies);
    document.getElementById('round-end-title').textContent = 'Round complete';
    document.getElementById('round-end-body').innerHTML = bodyHtml;
    document.getElementById('modal-round-end').classList.remove('hidden');
    document.getElementById('btn-round-continue').onclick=()=>{
      document.getElementById('modal-round-end').classList.add('hidden');
      showWinnerScreen(winner);
    };
    renderAll();
    return;
  }
 
  totals.sort((a,b)=>b.total-a.total);
  totals.forEach(t=>{
    bodyHtml += `<div class="row"><span>${t.p.name}</span><span>${t.total} pts</span></div>`;
  });
 
  const loser = totals[0];
  loser.p.eliminated = true;
  bodyHtml += `<div class="row eliminated"><span>${loser.p.name} eliminated (highest total: ${loser.total})</span></div>`;
 
  document.getElementById('round-end-title').textContent = `Round ${state.roundNumber} results`;
  document.getElementById('round-end-body').innerHTML = bodyHtml;
  document.getElementById('modal-round-end').classList.remove('hidden');
 
  document.getElementById('btn-round-continue').onclick=()=>{
    document.getElementById('modal-round-end').classList.add('hidden');
    const remaining = state.players.filter(p=>!p.eliminated);
    state.roundNumber++;
    if(remaining.length<=2){
      state.isFinal = true;
    }
    startRound();
  };
 
  renderAll();
}
 
function showWinnerScreen(winner){
  document.getElementById('winner-title').textContent = `${winner.name} wins the match!`;
  document.getElementById('winner-sub').textContent = `🏆 Total finals won: ${winner.trophies}`;
  document.getElementById('modal-winner').classList.remove('hidden');
}
document.getElementById('btn-winner-menu').onclick=()=>{
  document.getElementById('modal-winner').classList.add('hidden');
  showScreen('screen-start');
};
document.getElementById('btn-winner-again').onclick=()=>{
  document.getElementById('modal-winner').classList.add('hidden');
  state.players.forEach(p=>{ p.eliminated=false; });
  state.roundNumber=1;
  state.isFinal = state.players.length===2;
  startRound();
};
 
/* ============================================================
   HUMAN INTERACTION
   ============================================================ */
/* ============================================================
   CHEAT CODE — 5 fast clicks on a card, then 3 fast clicks on
   another of your cards, then 2 fast clicks on an opponent's
   card, reveals that opponent's whole hand.
   ============================================================ */
const CHEAT_WINDOW_MS = 500;
let cheat = { stage:0, cardA:null, countA:0, cardB:null, countB:0, opponentId:null, countC:0, lastTime:0 };
function resetCheat(){ cheat = { stage:0, cardA:null, countA:0, cardB:null, countB:0, opponentId:null, countC:0, lastTime:0 }; }
 
function registerCheatClick(identity, ownerId, isOwn){
  const now = Date.now();
  if(now - cheat.lastTime > CHEAT_WINDOW_MS) resetCheat();
  cheat.lastTime = now;
 
  if(cheat.stage===0){
    if(!isOwn){ resetCheat(); return; }
    if(cheat.cardA===identity){ cheat.countA++; } else { cheat.cardA=identity; cheat.countA=1; }
    if(cheat.countA>=5){ cheat.stage=1; }
    return;
  }
  if(cheat.stage===1){
    if(!isOwn || identity===cheat.cardA){ resetCheat(); return; }
    if(cheat.cardB===identity){ cheat.countB++; } else { cheat.cardB=identity; cheat.countB=1; }
    if(cheat.countB>=3){ cheat.stage=2; }
    return;
  }
  if(cheat.stage===2){
    if(isOwn){ resetCheat(); return; }
    if(cheat.opponentId===ownerId){ cheat.countC++; } else { cheat.opponentId=ownerId; cheat.countC=1; }
    if(cheat.countC>=2){
      revealOpponentHand(ownerId);
      resetCheat();
    }
    return;
  }
}
 
function revealOpponentHand(opponentId){
  const opp = byId(opponentId);
  if(!opp) return;
  document.getElementById('cheat-title').textContent = `🔓 ${opp.name}'s Hand Revealed`;
  const body = document.getElementById('cheat-body');
  if(opp.hand.length===0){
    body.innerHTML = `<div class="row"><span>No cards left.</span></div>`;
  } else {
    body.innerHTML = opp.hand.map(c=>`<div class="row"><span>${cardLabel(c)}</span></div>`).join('');
  }
  document.getElementById('modal-cheat').classList.remove('hidden');
  addLog(`🔓 Cheat activated — ${opp.name}'s hand was peeked at.`);
}
document.getElementById('btn-cheat-close').onclick=()=>{
  document.getElementById('modal-cheat').classList.add('hidden');
};
 
function toggleSelect(cardId){
  const player = activePlayer();
  if(!player || player.isBot) return;
  const card = player.hand.find(c=>c.id===cardId);
  if(!card) return;
  registerCheatClick(card.id, player.id, true);
 
  if(state.selected.includes(cardId)){
    state.selected = state.selected.filter(id=>id!==cardId);
  } else {
    if(state.selected.length===0){
      state.selected = [cardId];
    } else {
      const firstCard = player.hand.find(c=>c.id===state.selected[0]);
      if(firstCard.rank===card.rank){
        state.selected.push(cardId);
      } else {
        state.selected = [cardId]; // start a new selection
      }
    }
  }
  renderHand();
  updatePlayButton();
}
 
function updatePlayButton(){
  const btn = document.getElementById('btn-play-selected');
  const player = activePlayer();
  if(!player || player.isBot || state.selected.length===0){ btn.disabled=true; return; }
  const legal = legalPlaysFor(player.hand);
  const first = state.selected[0];
  btn.disabled = !legal.includes(first);
}
 
document.getElementById('btn-play-selected').onclick=()=>{
  const player = activePlayer();
  if(!player || player.isBot) return;
  const cards = state.selected.map(id=>player.hand.find(c=>c.id===id)).filter(Boolean);
  if(cards.length===0) return;
  state.lastPlayCount = cards.length;
  state.selected = [];
  resolvePlay(player, cards);
};
 
document.getElementById('draw-pile').onclick=()=>{
  const player = activePlayer();
  if(!player || player.isBot) return;
  handleDrawAction(player);
};
 
document.querySelectorAll('.suit-choice-btn[data-suit]').forEach(btn=>{
  btn.onclick=()=>{
    applyJSuitChoice(btn.dataset.suit);
  };
});
 
/* ============================================================
   BOT AI
   ============================================================ */
function botTakeTurn(){
  const player = activePlayer();
  if(!player) return;
 
  // 1. suit demand active
  if(state.pendingSuit){
    const matches = player.hand.filter(c=>c.suit===state.pendingSuit);
    const jacks = player.hand.filter(c=>c.rank==='J');
    if(matches.length>0){
      // play the lowest-value matching card to conserve strong cards
      matches.sort((a,b)=>cardValue(a)-cardValue(b));
      playBotCards(player, [matches[0]]);
    } else if(jacks.length>0){
      playBotCards(player, [jacks[0]]);
    } else {
      handleDrawAction(player);
    }
    return;
  }
 
  // 2. pending pick attack
  if(state.pendingPick>0){
    const jacks = player.hand.filter(c=>c.rank==='J');
    const sevens = player.hand.filter(c=>c.rank==='7');
    const jokers = player.hand.filter(c=>c.rank==='JOKER' && jokerColorOk(c));
    // block if hand is already thin (close to winning) or attack is big, else counter-attack if it helps dump cards
    if(jacks.length>0 && (player.hand.length<=4 || state.pendingPick>=6)){
      playBotCards(player, [jacks[0]]);
      return;
    }
    if(jokers.length>0){ playBotCards(player, [jokers[0]]); return; }
    if(sevens.length>0){ playBotCards(player, [sevens[0]]); return; }
    if(jacks.length>0){ playBotCards(player, [jacks[0]]); return; }
    handleDrawAction(player);
    return;
  }
 
  // 3. free play (after block/2-up) or normal
  const legalIds = legalPlaysFor(player.hand);
  if(legalIds.length===0){ handleDrawAction(player); return; }
 
  // group hand by rank among legal starters, prefer plays that shed the most value / most cards
  const candidates = legalIds.map(id=>player.hand.find(c=>c.id===id));
  // prefer non-special high-value dumps first, save J/Ace/2/Joker as utility unless hand is large
  const scored = candidates.map(c=>{
    let score = cardValue(c);
    if(['J','A','2','JOKER'].includes(c.rank)) score -= 15; // hold utility cards back a bit
    // bonus if we hold duplicates of this rank (can dump multiple)
    const dupes = player.hand.filter(h=>h.rank===c.rank).length;
    score += (dupes-1)*3;
    return {c, score, dupes};
  });
  scored.sort((a,b)=>b.score-a.score);
  const chosen = scored[0];
  const sameRank = player.hand.filter(h=>h.rank===chosen.c.rank);
  // dump all copies of that rank (bot goes big when it can)
  playBotCards(player, sameRank);
}
 
function playBotCards(player, cards){
  state.lastPlayCount = cards.length;
  addLog(`${player.name} is playing…`);
  resolvePlay(player, cards);
}
 
/* ============================================================
   RENDERING
   ============================================================ */
function suitSymbolHtml(card){
  if(card.rank==='JOKER') return '★';
  return SUITS[card.suit].symbol;
}
function buildCardEl(card, opts={}){
  const el = document.createElement('div');
  if(opts.faceDown){
    el.className = 'card card-back' + (opts.size?(' '+opts.size):'');
    return el;
  }
  const isJoker = card.rank==='JOKER';
  el.className = 'card ' + (isJoker? `joker joker-${card.jokerVariant}` : card.color) + (opts.size?(' '+opts.size):'');
  if(isJoker){
    el.innerHTML = `<div class="suit-mid">JOKER<br>★</div>`;
  } else {
    el.innerHTML = `
      <div class="rank-tl">${card.rank}${SUITS[card.suit].symbol}</div>
      <div class="suit-mid">${SUITS[card.suit].symbol}</div>
      <div class="rank-br">${card.rank}${SUITS[card.suit].symbol}</div>
    `;
  }
  if(opts.selected) el.classList.add('selected');
  if(opts.dealt) el.classList.add('dealt-anim');
  if(opts.onClick) el.addEventListener('click', opts.onClick);
  return el;
}
 
function renderAll(){
  renderHud();
  renderOpponents();
  renderPiles();
  renderBanners();
  renderHand();
  renderLog();
  updatePlayButton();
}
 
function renderHud(){
  document.getElementById('hud-round').textContent = `Round ${state.roundNumber}${state.isFinal?' — FINAL':''}`;
  const wrap = document.getElementById('hud-players');
  wrap.innerHTML='';
  const cur = activePlayer();
  state.players.forEach(p=>{
    const chip = document.createElement('div');
    chip.className = 'hud-player-chip' + (cur && cur.id===p.id ? ' active-turn':'') + (p.eliminated?' hidden':'');
    chip.innerHTML = `<span>${p.name}</span>${p.trophies?`<span class="trophy-count">🏆${p.trophies}</span>`:''}<span class="card-count">(${p.hand.length})</span>`;
    wrap.appendChild(chip);
  });
}
 
function renderOpponents(){
  const row = document.getElementById('opponents-row');
  row.innerHTML='';
  const humanId = getPrimaryHumanId();
  const cur = activePlayer();
  state.players.forEach(p=>{
    if(p.eliminated) return;
    if(cur && p.id===cur.id) return; // never show the player whose hand is on screen below
    if(p.id===humanId && state.mode==='bots') return; // don't show self in opponents row for vs-bots mode
    const div = document.createElement('div');
    div.className = 'opponent' + (cur && cur.id===p.id ? ' active-turn':'');
    const cardsWrap = document.createElement('div');
    cardsWrap.className='opponent-cards';
    const showCount = Math.min(p.hand.length, 8);
    for(let i=0;i<showCount;i++){
      const backEl = buildCardEl(null,{faceDown:true,size:'small'});
      backEl.addEventListener('click', ()=> registerCheatClick(p.id+':'+i, p.id, false));
      cardsWrap.appendChild(backEl);
    }
    const nameEl = document.createElement('div');
    nameEl.className='opponent-name';
    nameEl.textContent = `${p.name} (${p.hand.length})`;
    div.appendChild(cardsWrap);
    div.appendChild(nameEl);
    row.appendChild(div);
  });
}
function getPrimaryHumanId(){
  const h = state.players.find(p=>!p.isBot);
  return h? h.id : null;
}
 
function renderPiles(){
  document.getElementById('draw-count').textContent = state.deck.length;
  const dp = document.getElementById('discard-pile');
  dp.innerHTML='';
  const top = topCard();
  if(top) dp.appendChild(buildCardEl(top));
}
 
function renderBanners(){
  const pending = document.getElementById('pending-banner');
  if(state.pendingPick>0){
    pending.classList.remove('hidden');
    pending.textContent = `⚠ Next player must pick ${state.pendingPick} (or block with a J)`;
  } else {
    pending.classList.add('hidden');
  }
  const suitB = document.getElementById('suit-banner');
  if(state.pendingSuit){
    suitB.classList.remove('hidden');
    suitB.textContent = `Commanded suit: ${SUITS[state.pendingSuit].symbol} ${SUITS[state.pendingSuit].name}`;
  } else {
    suitB.classList.add('hidden');
  }
}
 
function renderHand(){
  const row = document.getElementById('hand-row');
  row.innerHTML='';
  const player = activePlayer();
  if(!player || player.isBot){
    return;
  }
  const sorted = [...player.hand].sort((a,b)=>{
    const sa = a.suit||'zz', sb = b.suit||'zz';
    if(sa!==sb) return sa.localeCompare(sb);
    return RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank);
  });
  sorted.forEach(card=>{
    const el = buildCardEl(card, {
      selected: state.selected.includes(card.id),
      onClick: ()=>toggleSelect(card.id)
    });
    row.appendChild(el);
  });
}
 
function renderLog(){
  const panel = document.getElementById('log-panel');
  panel.innerHTML = state.log.map(l=>`<div${l.highlight?' class="log-highlight"':''}>${l.msg}</div>`).join('');
}
 
/* ============================================================
   INIT
   ============================================================ */
renderPlayerSlots();
 
