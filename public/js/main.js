import { createSocket } from './socket.js';
import { Lobby } from './lobby.js';
import { AudioManager } from './audio.js';
import { AnimationManager } from './animation.js';
import { openModal } from './ui.js';
import { renderCommunity, renderSeats } from './renderer.js';

const socket = createSocket();
const lobby = new Lobby(socket);
const audio = new AudioManager();
const animation = new AnimationManager();
const $ = selector => document.querySelector(selector);
let session = null;
let state = null;
let suppressAnimations = false;

lobby.setup();

$('#modal')?.addEventListener('click', event => {
  if (event.target.classList.contains('modal-close')) event.currentTarget.close();
});

$('#soundButton').onclick = () => {
  audio.toggle();
  $('#soundButton').textContent = audio.enabled ? '🔊' : '🔇';
};
$('#fullscreenButton').onclick = () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
};

$('#homeButton').onclick = () => {
  if (!session) return;
  openModal($('#modal'), $('#modalContent'), '<h2>Về sảnh chính?</h2><p>Rời khỏi phòng hiện tại?</p><button id="confirmHome" class="danger">Rời phòng</button>');
  $('#confirmHome').onclick = () => { socket.emit('room:leave'); $('#modal').close(); showLobby(); };
};

$('#playBot').onclick = () => {
  socket.emit('room:create', lobby.payload({
    maxPlayers: 2, startingChips: 1000, smallBlind: 10, bigBlind: 20, turnTimeout: 30000
  }), response => {
    if (!response.ok) return showError(response.error);
    session = { playerId: response.playerId, token: response.token, roomCode: response.roomCode };
    saveSession();
    socket.emit('room:addBot', {}, botResponse => {
      if (!botResponse.ok) return showError(botResponse.error);
      socket.emit('room:start', {}, startResponse => {
        if (!startResponse?.ok) showError(startResponse?.error || 'Không thể bắt đầu ván');
      });
    });
  });
};

$('#createRoom').onclick = () => openCreateRoom();
$('#joinRoom').onclick = () => openJoinRoom();

function openCreateRoom() {
  openModal($('#modal'), $('#modalContent'), `<h2>Tạo phòng</h2>
    <div class="room-form">
      <label>Mật khẩu <input id="roomPassword" type="password" maxlength="20"></label>
      <label>Số người <select id="roomPlayers"><option>2</option><option>3</option><option>4</option><option selected>6</option></select></label>
      <label>Chip ban đầu <input id="roomChips" type="number" min="100" max="100000" value="1000"></label>
      <label>Small / Big Blind <span><input id="smallBlind" type="number" min="1" value="10" style="width:45%"> / <input id="bigBlind" type="number" min="2" value="20" style="width:45%"></span></label>
      <label>Thời gian lượt <select id="turnTimeout"><option value="15000">15 giây</option><option value="30000" selected>30 giây</option><option value="60000">60 giây</option></select></label>
      <button id="confirmCreate" class="gold">TẠO PHÒNG</button>
    </div>`);
  $('#confirmCreate').onclick = () => {
    socket.emit('room:create', lobby.payload({
      password: $('#roomPassword').value,
      maxPlayers: Number($('#roomPlayers').value),
      startingChips: Number($('#roomChips').value),
      smallBlind: Number($('#smallBlind').value),
      bigBlind: Number($('#bigBlind').value),
      turnTimeout: Number($('#turnTimeout').value)
    }), handleJoinResponse);
  };
}

function openJoinRoom() {
  openModal($('#modal'), $('#modalContent'), `<h2>Tham gia phòng</h2>
    <div class="room-form">
      <label>Mã phòng <input id="joinCode" maxlength="6" value="${new URLSearchParams(location.search).get('room') || ''}"></label>
      <label>Mật khẩu <input id="joinPassword" type="password"></label>
      <button id="confirmJoin" class="gold">THAM GIA</button>
    </div>`);
  $('#confirmJoin').onclick = () => {
    socket.emit('room:join', lobby.payload({
      code: $('#joinCode').value.toUpperCase(),
      password: $('#joinPassword').value
    }), handleJoinResponse);
  };
}

function handleJoinResponse(response) {
  if (!response.ok) return showError(response.error);
  session = { playerId: response.playerId, token: response.token, roomCode: response.roomCode };
  saveSession();
  $('#modal').close();
  state = null;
  showGame(response.state);
}

function showLobby() {
  $('#lobby').hidden = false;
  $('#gameScreen').hidden = true;
  session = null;
  localStorage.removeItem('royalFeltSession');
}

function showGame(nextState) {
  const previous = state;
  if (previous && previous.gameId === nextState.gameId
      && (nextState.stateVersion < previous.stateVersion
        || (nextState.stateVersion === previous.stateVersion && nextState.handId === previous.handId))) return;
  state = nextState;
  $('#lobby').hidden = true;
  $('#gameScreen').hidden = false;
  $('#roomCode').textContent = state.code;
  $('#waitingRoom').hidden = state.started;
  $('#tableArea').hidden = !state.started;
  $('#gameFooter').hidden = !state.started;
  renderState();
  if (!suppressAnimations && previous) animation.transition(previous, state);
  suppressAnimations = false;
}

function saveSession() {
  localStorage.setItem('royalFeltSession', JSON.stringify(session));
}

function renderState() {
  if (!state) return;
  $('#gameScreen').dataset.stateVersion = String(state.stateVersion);
  $('#waitingRoom').hidden = state.started;
  $('#tableArea').hidden = !state.started;
  $('#gameFooter').hidden = !state.started;
  $('#roomCode').textContent = state.code;
  $('#potValue').textContent = state.pot.toLocaleString('vi-VN');
  $('#stageLabel').textContent = ({ preflop: 'PRE-FLOP', flop: 'FLOP', turn: 'TURN', river: 'RIVER', showdown: 'SHOWDOWN' })[state.stage] || '';
  if (state.stage === 'gameover') $('#stageLabel').textContent = 'GAME OVER';
  renderSeats($('#seats'), state, session?.playerId);
  renderCommunity($('#communityCards'), state.board);
  renderWaiting();
  renderActions();
}

function renderWaiting() {
  const list = $('#memberList');
  list.innerHTML = '';
  state.players.forEach(player => {
    const member = document.createElement('div');
    member.className = 'member';
    member.innerHTML = `<div class="member-avatar">${['♠','♣','♦','♥'][player.avatar % 4]}</div>
      <div><b>${escapeHtml(player.name)}${player.id === state.ownerId ? ' 👑' : ''}</b><br>
      <small>${player.bot ? 'Bot' : player.ready ? 'Sẵn sàng' : 'Đang chờ'}</small></div>`;
    list.append(member);
  });
  $('#startButton').hidden = state.ownerId !== session?.playerId;
  $('#startButton').disabled = state.players.length < 2 || state.players.some(player => !player.bot && !player.ready);
  $('#readyButton').textContent = state.players.find(p => p.id === session?.playerId)?.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng';
}

function renderActions() {
  const me = state.players.find(p => p.id === session?.playerId);
  const myTurn = state.turnPlayerId === session?.playerId;
  const gameOver = state.stage === 'gameover';
  $('#bettingControls').hidden = gameOver;
  $('#replayButton').hidden = !gameOver || state.ownerId !== session?.playerId;
  if (gameOver) {
    $('#actionNotice').textContent = 'TRẬN ĐẤU KẾT THÚC · Chủ phòng có thể bắt đầu trận mới';
  } else if (state.stage === 'showdown') {
    const payouts = {};
    for (const pot of state.pots || []) {
      for (const [playerId, amount] of Object.entries(pot.payouts)) {
        payouts[playerId] = (payouts[playerId] || 0) + amount;
      }
    }
    $('#actionNotice').textContent = state.winners.map(playerId => {
      const winner = state.players.find(player => player.id === playerId);
      return `${winner?.name || 'Người chơi'}${winner?.handResult?.name ? ` · ${winner.handResult.name}` : ''} +${(payouts[playerId] || 0).toLocaleString('vi-VN')}`;
    }).join(' | ');
  } else {
    $('#actionNotice').textContent = myTurn ? 'ĐẾN LƯỢT BẠN' : '';
  }
  ['foldButton', 'checkCallButton', 'allInButton'].forEach(id => $(`#${id}`).disabled = !myTurn);
  $('#raiseButton').disabled = !myTurn || !state.canRaise;
  if (!me) return;
  const highBet = Math.max(0, ...state.players.map(p => p.bet));
  const toCall = highBet - me.bet;
  $('#checkCallButton').textContent = toCall ? `Theo ${toCall}` : 'Nhường';
  $('#checkCallButton').dataset.action = toCall ? 'call' : 'check';
  $('#raiseAmount').max = me.chips + me.bet;
  $('#raiseAmount').min = Math.min(me.chips + me.bet, highBet + state.minRaise);
  $('#raiseAmount').value = $('#raiseAmount').min;
}

['foldButton', 'checkCallButton', 'raiseButton', 'allInButton'].forEach(id => {
  $(`#${id}`).onclick = () => {
    const action = $(`#${id}`).dataset.action;
    const payload = {
      stateVersion: state.stateVersion,
      gameId: state.gameId,
      handId: state.handId,
      actionId: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`,
      ...(action === 'raise' ? { amount: Number($('#raiseAmount').value) } : {})
    };
    socket.emit(action === 'fold' ? 'player:fold' : action === 'check' ? 'player:check'
      : action === 'call' ? 'player:call' : action === 'raise' ? 'player:raise' : 'player:allIn', payload, response => {
        if (!response?.ok) showError(response?.error);
        else audio.play(action);
      });
  };
});

$('#readyButton').onclick = () => {
  const me = state?.players.find(p => p.id === session?.playerId);
  socket.emit('room:ready', { ready: !me?.ready });
};
$('#startButton').onclick = () => socket.emit('room:start', {}, response => {
  if (!response?.ok) showError(response?.error);
});
$('#replayButton').onclick = () => socket.emit('room:start', {}, response => {
  if (!response?.ok) showError(response?.error);
});
$('#leaveRoom').onclick = () => socket.emit('room:leave', {}, () => showLobby());

$('#copyCode').onclick = () => copyText(state.code);
$('#copyInvite').onclick = () => copyText(`${location.origin}${location.pathname}?room=${state.code}`);
$('#chatSend').onclick = sendChat;
$('#chatInput').onkeydown = event => { if (event.key === 'Enter') sendChat(); };

function sendChat() {
  const text = $('#chatInput').value;
  if (!text.trim()) return;
  socket.emit('chat:send', { text });
  $('#chatInput').value = '';
}

socket.on('room:updated', nextState => {
  if (session) showGame(nextState);
});
socket.on('game:started', () => {});
socket.on('game:state', nextState => showGame(nextState));
socket.on('disconnect', () => {
  if (!session) return;
  suppressAnimations = true;
  animation.cancelAll();
});
socket.on('player:action', payload => {
  audio.play(payload.action);
});
socket.on('chat:message', message => {
  const line = document.createElement('div');
  line.textContent = `[${new Date(message.timestamp).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}] ${message.name}: ${message.text}`;
  $('#chatMessages').append(line);
  $('#chatMessages').scrollTop = $('#chatMessages').scrollHeight;
  showChatBubble(message);
});
socket.on('room:error', error => showError(error.message));

function showChatBubble(message) {
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble';
  bubble.textContent = message.text;
  const seat = [...document.querySelectorAll('.seat')].find(el => el.dataset.playerId === message.playerId);
  const rect = seat?.getBoundingClientRect();
  bubble.style.left = `${rect ? rect.left : window.innerWidth / 2}px`;
  bubble.style.top = `${rect ? rect.top - 50 : 100}px`;
  document.body.append(bubble);
  setTimeout(() => bubble.remove(), 3000);
}

function copyText(text) {
  navigator.clipboard?.writeText(text).catch(() => {});
}

function showError(message) {
  openModal($('#modal'), $('#modalContent'), `<h2>Thông báo</h2><p>${escapeHtml(message)}</p>`);
}

function escapeHtml(text) {
  const el = document.createElement('span');
  el.textContent = text;
  return el.innerHTML;
}

document.querySelectorAll('[data-dialog]').forEach(button => button.onclick = () => openInfo(button.dataset.dialog));

function openInfo(type) {
  const content = {
    rules: '<h2>Luật Texas Hold’em</h2><p>Mỗi người có 2 lá riêng và ghép với tối đa 5 lá chung để tạo tay bài mạnh nhất. Theo, tố, all-in và bỏ bài diễn ra theo lượt trên server.</p>',
    ranking: '<h2>Xếp hạng bài</h2><ol><li>Sảnh chúa</li><li>Thùng phá sảnh</li><li>Tứ quý</li><li>Cù lũ</li><li>Thùng</li><li>Sảnh</li><li>Sám cô</li><li>Hai đôi</li><li>Một đôi</li><li>Mậu thầu</li></ol>',
    guide: '<h2>Hướng dẫn</h2><p>Nhập tên, chọn avatar, tạo phòng hoặc tham gia bằng mã. Chủ phòng có thể thêm Bot và bắt đầu khi đủ 2 người.</p>'
  }[type];
  openModal($('#modal'), $('#modalContent'), content);
}

async function reconnect() {
  const saved = localStorage.getItem('royalFeltSession');
  if (!saved) return;
  try {
    session = JSON.parse(saved);
    suppressAnimations = true;
    socket.emit('player:reconnect', session, response => {
      if (response?.ok) {
        state = null;
        showGame(response.state);
      }
      else localStorage.removeItem('royalFeltSession');
    });
  } catch { localStorage.removeItem('royalFeltSession'); }
}
socket.on('connect', reconnect);

setInterval(() => {
  if (!state?.turnDeadlineAt || !state.turnPlayerId) return;
  const left = Math.max(0, state.turnDeadlineAt - Date.now());
  const progress = Math.max(0, Math.min(100, left / state.turnTimeout * 100));
  const activeSeat = document.querySelector('.seat.active .turn-timer');
  if (activeSeat) activeSeat.style.setProperty('--progress', `${progress}%`);
}, 250);
