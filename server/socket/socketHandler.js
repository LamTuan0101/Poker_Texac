import crypto from 'node:crypto';
import Player from '../game/Player.js';

export default function registerSocketHandler(io, roomManager) {
  io.on('connection', socket => {
    socket.on('room:create', (payload = {}, ack) => {
      try {
        const playerId = crypto.randomUUID();
        const token = crypto.randomUUID();
        const room = roomManager.create({
          ownerId: playerId,
          maxPlayers: Number(payload.maxPlayers) || 6,
          startingChips: Number(payload.startingChips) || 1000,
          smallBlind: Number(payload.smallBlind) || 10,
          bigBlind: Number(payload.bigBlind) || 20,
          turnTimeout: Number(payload.turnTimeout) || 30000
        });
        room.password = typeof payload.password === 'string' ? payload.password : null;
        const player = new Player({
          id: playerId, name: String(payload.name || 'Người chơi').slice(0, 20),
          avatar: Number(payload.avatar) || 0, socketId: socket.id,
          reconnectToken: token, chips: room.startingChips
        });
        room.addPlayer(player);
        socket.data.playerId = playerId;
        socket.data.roomCode = room.code;
        socket.data.token = token;
        socket.join(room.code);
        ack?.({ ok: true, roomCode: room.code, playerId, token, state: room.publicState(playerId) });
        io.to(room.code).emit('room:updated', room.publicState());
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
          id: playerId, name: String(payload.name || 'Người chơi').slice(0, 20),
          avatar: Number(payload.avatar) || 0, socketId: socket.id,
          reconnectToken: token, chips: room.startingChips
        });
        room.addPlayer(player);
        socket.data.playerId = playerId;
        socket.data.roomCode = room.code;
        socket.data.token = token;
        socket.join(room.code);
        ack?.({ ok: true, roomCode: room.code, playerId, token, state: room.publicState(playerId) });
        io.to(room.code).emit('room:updated', room.publicState());
      } catch (error) {
        ack?.({ ok: false, error: error.message });
        socket.emit('room:error', { message: error.message });
      }
    });

    socket.on('room:ready', (payload = {}, ack) => {
      const room = roomManager.get(socket.data.roomCode);
      const player = room?.players.find(p => p.id === socket.data.playerId);
      if (!room || !player) return;
      player.ready = payload.ready !== false;
      room.bump();
      io.to(room.code).emit('room:updated', room.publicState());
      ack?.({ ok: true });
    });

    socket.on('room:addBot', (_payload = {}, ack) => {
      try {
        const room = roomManager.get(socket.data.roomCode);
        if (!room) throw new Error('Không có trong phòng');
        if (room.ownerId !== socket.data.playerId) throw new Error('Chỉ chủ phòng có thể thêm Bot');
        room.addBot(`Bot ${room.players.filter(p => p.bot).length + 1}`);
        io.to(room.code).emit('room:updated', room.publicState());
        ack?.({ ok: true });
      } catch (error) { ack?.({ ok: false, error: error.message }); }
    });

    socket.on('room:removeBot', (payload = {}, ack) => {
      const room = roomManager.get(socket.data.roomCode);
      const player = room?.players.find(p => p.id === payload.playerId);
      if (!room || room.ownerId !== socket.data.playerId) return ack?.({ ok: false, error: 'Không có quyền' });
      if (!player?.bot) return ack?.({ ok: false, error: 'Không phải Bot' });
      room.removePlayer(player.id);
      io.to(room.code).emit('room:updated', room.publicState());
      ack?.({ ok: true });
    });

    socket.on('room:start', (_payload = {}, ack) => {
      try {
        const room = roomManager.get(socket.data.roomCode);
        room.start(socket.data.playerId);
        io.to(room.code).emit('game:started', room.publicState());
        emitGameState(io, room);
        scheduleTurn(io, room);
        ack?.({ ok: true });
      } catch (error) { ack?.({ ok: false, error: error.message }); }
    });

    socket.on('room:leave', (_payload = {}, ack) => {
      leaveRoom(io, socket, roomManager);
      ack?.({ ok: true });
    });

    socket.on('player:reconnect', (payload = {}, ack) => {
      const room = roomManager.get(payload.roomCode);
      const player = room?.players.find(p => p.id === payload.playerId);
      if (!room || !player || player.reconnectToken !== payload.token) {
        return ack?.({ ok: false, error: 'Phiên reconnect không hợp lệ' });
      }
      player.socketId = socket.id;
      player.connected = true;
      socket.data.playerId = player.id;
      socket.data.roomCode = room.code;
      socket.data.token = payload.token;
      socket.join(room.code);
      io.to(room.code).emit('player:reconnected', { playerId: player.id });
      emitGameState(io, room);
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
          const amount = Number(payload.amount) || 0;
          room.handleAction(socket.data.playerId, action, amount);
          io.to(room.code).emit('player:action', {
            playerId: socket.data.playerId, action, amount,
            gameId: room.gameId, handId: room.handId, stateVersion: room.stateVersion
          });
          emitGameState(io, room);
          scheduleTurn(io, room);
          ack?.({ ok: true });
          runBots(io, room);
        } catch (error) { ack?.({ ok: false, error: error.message }); }
      });
    }

    socket.on('chat:send', (payload = {}, ack) => {
      const room = roomManager.get(socket.data.roomCode);
      const player = room?.players.find(p => p.id === socket.data.playerId);
      const text = String(payload.text || '').trim().slice(0, 160);
      if (!room || !player || !text) return ack?.({ ok: false });
      io.to(room.code).emit('chat:message', {
        playerId: player.id, name: player.name, avatar: player.avatar,
        text, timestamp: Date.now()
      });
      ack?.({ ok: true });
    });

    socket.on('disconnect', () => {
      const room = roomManager.get(socket.data.roomCode);
      const player = room?.players.find(p => p.id === socket.data.playerId);
      if (!room || !player) return;
      player.connected = false;
      io.to(room.code).emit('player:disconnected', { playerId: player.id });
      if (!room.started) return;
      setTimeout(() => {
        if (!player.connected) {
          if (room.started) {
            try {
              const high = room.getHighBet();
              const current = room.getCurrent();
              if (current?.id === player.id) {
                room.handleAction(player.id, high - player.bet === 0 ? 'check' : 'fold');
                emitGameState(io, room);
                scheduleTurn(io, room);
              }
            } catch {}
          }
        }
      }, 60000);
    });
  });
}

function emitGameState(io, room) {
  for (const player of room.players) {
    if (player.bot || !player.connected) continue;
    io.sockets.sockets.forEach(socket => {
      if (socket.data.playerId === player.id) socket.emit('game:state', room.publicState(player.id));
    });
  }
  io.to(room.code).emit('game:state', room.publicState());
}

function scheduleTurn(io, room) {
  clearTimeout(room.timeout);
  if (!room.started || room.stage === 'waiting' || room.stage === 'showdown') return;
  room.timeout = setTimeout(() => {
    const player = room.getCurrent();
    if (!player) return;
    try {
      const high = room.getHighBet();
      const action = high - player.bet === 0 ? 'check' : 'fold';
      room.handleAction(player.id, action);
      io.to(room.code).emit('player:action', { playerId: player.id, action, timeout: true });
      emitGameState(io, room);
      scheduleTurn(io, room);
      runBots(io, room);
    } catch {}
  }, room.turnTimeout);
}

function runBots(io, room) {
  if (!room.started || room.stage === 'showdown') return;
  const bot = room.getCurrent();
  if (!bot?.bot) return;
  setTimeout(() => {
    try {
      if (room.getCurrent()?.id !== bot.id) return;
      const high = room.getHighBet();
      const toCall = high - bot.bet;
      const action = toCall > 0 && bot.chips < toCall ? 'allin'
        : toCall > 0 && Math.random() < 0.25 ? 'fold'
        : toCall > 0 ? 'call'
        : Math.random() < 0.2 ? 'raise' : 'check';
      const amount = action === 'raise' ? Math.min(bot.chips + bot.bet, high + room.minRaise) : 0;
      room.handleAction(bot.id, action, amount);
      io.to(room.code).emit('player:action', { playerId: bot.id, action, amount });
      emitGameState(io, room);
      scheduleTurn(io, room);
      runBots(io, room);
    } catch {}
  }, 800);
}

function leaveRoom(io, socket, roomManager) {
  const room = roomManager?.get(socket.data.roomCode);
  if (!room) return;
  room.removePlayer(socket.data.playerId);
  socket.leave(room.code);
  io.to(room.code).emit('room:updated', room.publicState());
  socket.data.roomCode = null;
}
