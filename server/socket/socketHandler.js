import crypto from 'node:crypto';
import Player from '../game/Player.js';

const RECONNECT_GRACE_MS = 60_000;

export default function registerSocketHandler(io, roomManager) {
  io.on('connection', socket => {
    socket.on('room:create', (payload = {}, ack) => {
      try {
        const playerId = crypto.randomUUID();
        const token = crypto.randomUUID();
        const maxPlayers = Number(payload.maxPlayers) || 6;
        const startingChips = Number(payload.startingChips) || 1000;
        const smallBlind = Number(payload.smallBlind) || 10;
        const bigBlind = Number(payload.bigBlind) || 20;
        const turnTimeout = Number(payload.turnTimeout) || 30_000;
        if (![2, 3, 4, 5, 6].includes(maxPlayers)) throw new Error('Số người chơi không hợp lệ');
        if (!Number.isSafeInteger(startingChips) || startingChips < 100 || startingChips > 100_000) throw new Error('Số chip ban đầu không hợp lệ');
        if (!Number.isSafeInteger(smallBlind) || !Number.isSafeInteger(bigBlind) || smallBlind < 1 || bigBlind < smallBlind) {
          throw new Error('Mức blind không hợp lệ');
        }
        if (![15_000, 30_000, 60_000].includes(turnTimeout)) throw new Error('Thời gian lượt không hợp lệ');

        const room = roomManager.create({ ownerId: playerId, maxPlayers, startingChips, smallBlind, bigBlind, turnTimeout });
        room.password = typeof payload.password === 'string' ? payload.password.slice(0, 40) : null;
        const player = new Player({
          id: playerId,
          name: String(payload.name || 'Người chơi').trim().slice(0, 20),
          avatar: Number(payload.avatar) || 0,
          socketId: socket.id,
          reconnectToken: token,
          chips: room.startingChips
        });
        room.addPlayer(player);
        attachPlayer(socket, room, player, token);
        ack?.({ ok: true, roomCode: room.code, playerId, token, state: room.publicState(playerId) });
        emitRoomState(io, room);
      } catch (error) {
        ack?.({ ok: false, error: error.message });
        socket.emit('room:error', { message: error.message });
      }
    });

    socket.on('room:join', (payload = {}, ack) => {
      try {
        const room = roomManager.get(payload.code);
        if (!room) throw new Error('Không tìm thấy phòng');
        if (room.password && room.password !== payload.password) throw new Error('Mật khẩu phòng không đúng');
        if (room.started) throw new Error('Phòng đang chơi');
        const playerId = crypto.randomUUID();
        const token = crypto.randomUUID();
        const player = new Player({
          id: playerId,
          name: String(payload.name || 'Người chơi').trim().slice(0, 20),
          avatar: Number(payload.avatar) || 0,
          socketId: socket.id,
          reconnectToken: token,
          chips: room.startingChips
        });
        room.addPlayer(player);
        attachPlayer(socket, room, player, token);
        ack?.({ ok: true, roomCode: room.code, playerId, token, state: room.publicState(playerId) });
        emitRoomState(io, room);
      } catch (error) {
        ack?.({ ok: false, error: error.message });
        socket.emit('room:error', { message: error.message });
      }
    });

    socket.on('room:ready', (payload = {}, ack) => {
      const room = roomManager.get(socket.data.roomCode);
      const player = room?.players.find(candidate => candidate.id === socket.data.playerId);
      if (!room || !player || room.started) return ack?.({ ok: false, error: 'Không thể cập nhật trạng thái sẵn sàng' });
      player.ready = payload.ready !== false;
      room.bump();
      emitRoomState(io, room);
      ack?.({ ok: true });
    });

    socket.on('room:addBot', (_payload = {}, ack) => {
      try {
        const room = roomManager.get(socket.data.roomCode);
        if (!room) throw new Error('Không có trong phòng');
        if (room.ownerId !== socket.data.playerId) throw new Error('Chỉ chủ phòng có thể thêm Bot');
        room.addBot(`Bot ${room.players.filter(player => player.bot).length + 1}`);
        emitRoomState(io, room);
        ack?.({ ok: true });
      } catch (error) { ack?.({ ok: false, error: error.message }); }
    });

    socket.on('room:removeBot', (payload = {}, ack) => {
      const room = roomManager.get(socket.data.roomCode);
      const player = room?.players.find(candidate => candidate.id === payload.playerId);
      if (!room || room.ownerId !== socket.data.playerId) return ack?.({ ok: false, error: 'Không có quyền' });
      if (!player?.bot || room.started) return ack?.({ ok: false, error: 'Không thể xóa Bot' });
      room.removePlayer(player.id);
      emitRoomState(io, room);
      ack?.({ ok: true });
    });

    socket.on('room:start', (_payload = {}, ack) => {
      try {
        const room = roomManager.get(socket.data.roomCode);
        if (!room) throw new Error('Không có trong phòng');
        room.start(socket.data.playerId);
        io.to(room.code).emit('game:started', {
          gameId: room.gameId,
          handId: room.handId,
          stateVersion: room.stateVersion
        });
        scheduleTurn(io, room);
        publishGameState(io, room);
        runBots(io, room);
        ack?.({ ok: true });
      } catch (error) { ack?.({ ok: false, error: error.message }); }
    });

    socket.on('room:leave', (_payload = {}, ack) => {
      leaveRoom(io, socket, roomManager);
      ack?.({ ok: true });
    });

    socket.on('player:reconnect', (payload = {}, ack) => {
      const room = roomManager.get(payload.roomCode);
      const player = room?.players.find(candidate => candidate.id === payload.playerId);
      const withinGrace = player?.disconnectedAt == null
        || Date.now() - player.disconnectedAt <= RECONNECT_GRACE_MS;
      if (!room || !player || player.reconnectToken !== payload.token || !withinGrace) {
        return ack?.({ ok: false, error: 'Phiên reconnect không hợp lệ hoặc đã hết hạn' });
      }
      if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
      if (player.socketId && player.socketId !== socket.id) {
        io.sockets.sockets.get(player.socketId)?.disconnect(true);
      }
      player.socketId = socket.id;
      player.connected = true;
      player.disconnectedAt = null;
      attachPlayer(socket, room, player, payload.token);
      io.to(room.code).emit('player:reconnected', { playerId: player.id });
      publishGameState(io, room);
      ack?.({ ok: true, state: room.publicState(player.id) });
    });

    for (const event of ['player:fold', 'player:check', 'player:call', 'player:raise', 'player:allIn']) {
      socket.on(event, (payload = {}, ack) => {
        try {
          const room = roomManager.get(socket.data.roomCode);
          if (!room) throw new Error('Không có trong phòng');
          const action = event === 'player:fold' ? 'fold'
            : event === 'player:check' ? 'check'
            : event === 'player:call' ? 'call'
            : event === 'player:raise' ? 'raise' : 'allin';
          const result = room.handleAction(
            socket.data.playerId,
            action,
            Number.isSafeInteger(payload.amount) ? payload.amount : 0,
            {
              actionId: payload.actionId,
              gameId: payload.gameId,
              handId: payload.handId,
              stateVersion: payload.stateVersion
            }
          );
          if (result.duplicate) {
            ack?.(result);
            return;
          }
          scheduleTurn(io, room);
          io.to(room.code).emit('player:action', {
            playerId: socket.data.playerId,
            action,
            amount: Number(payload.amount) || 0,
            gameId: room.gameId,
            handId: room.handId,
            stateVersion: room.stateVersion
          });
          publishGameState(io, room);
          runBots(io, room);
          ack?.(result);
        } catch (error) { ack?.({ ok: false, error: error.message }); }
      });
    }

    socket.on('chat:send', (payload = {}, ack) => {
      const room = roomManager.get(socket.data.roomCode);
      const player = room?.players.find(candidate => candidate.id === socket.data.playerId);
      const text = String(payload.text || '').trim().slice(0, 160);
      if (!room || !player || !text) return ack?.({ ok: false });
      io.to(room.code).emit('chat:message', {
        playerId: player.id,
        name: player.name,
        avatar: player.avatar,
        text,
        timestamp: Date.now()
      });
      ack?.({ ok: true });
    });

    socket.on('disconnect', () => handleDisconnect(io, roomManager, socket));
  });
}

function attachPlayer(socket, room, player, token) {
  socket.data.playerId = player.id;
  socket.data.roomCode = room.code;
  socket.data.token = token;
  player.socketId = socket.id;
  player.connected = true;
  player.disconnectedAt = null;
  socket.join(room.code);
}

function emitRoomState(io, room) {
  for (const socket of io.sockets.sockets.values()) {
    if (socket.data.roomCode === room.code && socket.data.playerId) {
      socket.emit('room:updated', room.publicState(socket.data.playerId));
    }
  }
}

function publishGameState(io, room) {
  for (const socket of io.sockets.sockets.values()) {
    if (socket.data.roomCode === room.code && socket.data.playerId) {
      socket.emit('game:state', room.publicState(socket.data.playerId));
    }
  }
}

function scheduleTurn(io, room) {
  clearTimeout(room.timeout);
  room.timeout = null;
  room.turnDeadlineAt = null;
  if (room.stage === 'showdown') {
    scheduleNextHand(io, room);
    return;
  }
  if (!room.started || room.stage === 'waiting' || room.stage === 'gameover') {
    room.turnDeadlineAt = null;
    return;
  }
  const player = room.getCurrent();
  if (!player || player.bot) {
    room.turnDeadlineAt = null;
    return;
  }
  const turnPlayerId = player.id;
  room.turnDeadlineAt = Date.now() + room.turnTimeout;
  room.timeout = setTimeout(() => {
    if (room.getCurrent()?.id !== turnPlayerId || room.stage === 'showdown') return;
    try {
      const current = room.getCurrent();
      const action = current.bet >= room.currentBet ? 'check' : 'fold';
      room.handleAction(current.id, action, 0, { actionId: `timeout-${room.handId}-${room.stateVersion}` });
      scheduleTurn(io, room);
      io.to(room.code).emit('player:action', { playerId: current.id, action, timeout: true });
      publishGameState(io, room);
      runBots(io, room);
    } catch (error) {
      console.error(`Timeout action failed in room ${room.code}:`, error);
    }
  }, room.turnTimeout);
}

function scheduleNextHand(io, room) {
  if (room.nextHandTimer || room.stage !== 'showdown') return;
  room.nextHandTimer = setTimeout(() => {
    room.nextHandTimer = null;
    room.nextHand();
    scheduleTurn(io, room);
    publishGameState(io, room);
    if (room.stage !== 'gameover') {
      runBots(io, room);
    }
  }, 5000);
}

function runBots(io, room) {
  clearTimeout(room.botTimer);
  const bot = room.getCurrent();
  if (!room.started || room.stage === 'showdown' || room.stage === 'gameover' || !bot?.bot) return;
  room.botTimer = setTimeout(() => {
    if (room.getCurrent()?.id !== bot.id) return;
    try {
      const toCall = Math.max(0, room.currentBet - bot.bet);
      let action;
      let amount = 0;
      if (toCall > 0) {
        action = bot.chips < toCall ? 'allin' : Math.random() < 0.2 ? 'fold' : 'call';
      } else {
        action = 'check';
        const maximum = bot.bet + bot.chips;
        const target = Math.min(maximum, room.currentBet + room.minRaise);
        if (room.raiseRights.has(bot.id) && target > room.currentBet && Math.random() < 0.2) {
          action = target === maximum && target - room.currentBet < room.minRaise ? 'allin' : 'raise';
          amount = action === 'raise' ? target : 0;
        }
      }
      room.handleAction(bot.id, action, amount, { actionId: `bot-${room.handId}-${room.stateVersion}` });
      scheduleTurn(io, room);
      io.to(room.code).emit('player:action', { playerId: bot.id, action, amount, gameId: room.gameId, handId: room.handId });
      publishGameState(io, room);
      runBots(io, room);
    } catch (error) {
      console.error(`Bot action failed in room ${room.code}:`, error);
    }
  }, 800);
}

function handleDisconnect(io, roomManager, socket) {
  const room = roomManager.get(socket.data.roomCode);
  const player = room?.players.find(candidate => candidate.id === socket.data.playerId);
  if (!room || !player || player.socketId !== socket.id) return;
  player.connected = false;
  player.disconnectedAt = Date.now();
  io.to(room.code).emit('player:disconnected', { playerId: player.id });
  player.disconnectTimer = setTimeout(() => {
    if (player.connected || room.players.find(candidate => candidate.id === player.id) !== player) return;
    if (room.stage === 'waiting' || room.stage === 'gameover') {
      room.removePlayer(player.id);
      emitRoomState(io, room);
      return;
    }
    if (room.stage === 'showdown') {
      room.removePlayer(player.id);
      publishGameState(io, room);
      return;
    }
    player.leaveAfterHand = true;
    player.reconnectToken = null;
    if (!player.folded) {
      const isTurn = room.getCurrent()?.id === player.id;
      if (isTurn) {
        try {
          room.handleAction(player.id, player.bet >= room.currentBet ? 'check' : 'fold');
        } catch (error) {
          console.error(`Disconnect fold failed in room ${room.code}:`, error);
        }
      } else {
        player.folded = true;
        player.lastAction = 'Mất kết nối';
        room.pendingActions.delete(player.id);
        room.raiseRights.delete(player.id);
        room.bump();
        room.normalizeTurnAndAdvance();
      }
    }
    scheduleTurn(io, room);
    publishGameState(io, room);
    runBots(io, room);
  }, RECONNECT_GRACE_MS);
  player.disconnectTimer.unref?.();
}

function leaveRoom(io, socket, roomManager) {
  const room = roomManager.get(socket.data.roomCode);
  if (!room) return;
  const player = room.players.find(candidate => candidate.id === socket.data.playerId);
  if (player?.disconnectTimer) clearTimeout(player.disconnectTimer);
  room.removePlayer(socket.data.playerId);
  socket.leave(room.code);
  socket.data.roomCode = null;
  if (room.started) {
    scheduleTurn(io, room);
    publishGameState(io, room);
    runBots(io, room);
  } else {
    emitRoomState(io, room);
  }
}
