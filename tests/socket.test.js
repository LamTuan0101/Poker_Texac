import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { io as createClient } from 'socket.io-client';
import RoomManager from '../server/game/RoomManager.js';
import registerSocketHandler from '../server/socket/socketHandler.js';

function onceWithTimeout(socket, event, timeout = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting ${event}`)), timeout);
    socket.once(event, data => { clearTimeout(timer); resolve(data); });
  });
}

test('two socket clients can create, join, and reconnect', async () => {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server);
  registerSocketHandler(io, new RoomManager());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const a = createClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false });
  await onceWithTimeout(a, 'connect');
  const created = await new Promise(resolve => a.emit('room:create', {
    name: 'Người A', avatar: 0, maxPlayers: 2, startingChips: 1000,
    smallBlind: 10, bigBlind: 20, turnTimeout: 30000
  }, resolve));
  assert.equal(created.ok, true);
  assert.match(created.roomCode, /^[A-F0-9]{6}$/);

  const b = createClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false });
  await onceWithTimeout(b, 'connect');
  const joined = await new Promise(resolve => b.emit('room:join', {
    code: created.roomCode, name: 'Người B', avatar: 1
  }, resolve));
  assert.equal(joined.ok, true);

  b.disconnect();
  a.disconnect();
  server.closeAllConnections();
  io.close();
});
