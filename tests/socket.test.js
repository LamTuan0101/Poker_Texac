import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { io as createClient } from 'socket.io-client';
import RoomManager from '../server/game/RoomManager.js';
import registerSocketHandler from '../server/socket/socketHandler.js';

function onceWithTimeout(socket, event, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting ${event}`)), timeout);
    socket.once(event, data => { clearTimeout(timer); resolve(data); });
  });
}

function emitAck(socket, event, payload) {
  return new Promise(resolve => socket.emit(event, payload, resolve));
}

async function harness(t) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server);
  const roomManager = new RoomManager();
  registerSocketHandler(io, roomManager);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const clients = [];
  t.after(() => {
    for (const client of clients) client.disconnect();
    for (const room of roomManager.rooms.values()) {
      clearTimeout(room.timeout);
      clearTimeout(room.nextHandTimer);
      clearTimeout(room.botTimer);
      for (const player of room.players) clearTimeout(player.disconnectTimer);
    }
    server.closeAllConnections();
    io.close();
  });
  const connect = async () => {
    const client = createClient(url, { transports: ['websocket'], reconnection: false });
    clients.push(client);
    await onceWithTimeout(client, 'connect');
    return client;
  };
  return { connect, roomManager };
}

test('two clients receive private cards, reconnect by token, and complete a hand', async t => {
  const { connect, roomManager } = await harness(t);
  const a = await connect();
  const created = await emitAck(a, 'room:create', {
    name: 'Người A', avatar: 0, maxPlayers: 2, startingChips: 1000,
    smallBlind: 10, bigBlind: 20, turnTimeout: 15000
  });
  assert.equal(created.ok, true);
  assert.match(created.roomCode, /^[A-F0-9]{6}$/);

  const b = await connect();
  const joined = await emitAck(b, 'room:join', {
    code: created.roomCode, name: 'Người B', avatar: 1
  });
  assert.equal(joined.ok, true);
  const room = roomManager.get(created.roomCode);

  b.disconnect();
  await new Promise(resolve => setTimeout(resolve, 30));
  let bReconnect = await connect();
  const invalid = await emitAck(bReconnect, 'player:reconnect', {
    roomCode: created.roomCode, playerId: joined.playerId, token: 'wrong'
  });
  assert.equal(invalid.ok, false);
  const reconnected = await emitAck(bReconnect, 'player:reconnect', {
    roomCode: created.roomCode, playerId: joined.playerId, token: joined.token
  });
  assert.equal(reconnected.ok, true, JSON.stringify(reconnected));
  assert.equal(reconnected.state.players.find(player => player.id === joined.playerId).holeCards.length, 0);

  const readyState = onceWithTimeout(a, 'room:updated');
  assert.equal((await emitAck(bReconnect, 'room:ready', { ready: true })).ok, true);
  await readyState;
  const eventsA = [];
  const eventsB = [];
  a.on('game:state', state => eventsA.push(state));
  bReconnect.on('game:state', state => eventsB.push(state));
  assert.equal((await emitAck(a, 'room:start', {})).ok, true);

  const waitForState = (events, predicate) => new Promise((resolve, reject) => {
    let poll;
    const timeout = setTimeout(() => {
      clearInterval(poll);
      reject(new Error('Timeout waiting for game state'));
    }, 4000);
    const check = state => {
      if (!predicate(state)) return;
      clearTimeout(timeout);
      resolve(state);
    };
    events.forEach(check);
    poll = setInterval(() => {
      for (const state of events) {
        if (predicate(state)) {
          clearInterval(poll);
          clearTimeout(timeout);
          resolve(state);
          return;
        }
      }
    }, 10);
  });
  let stateA = await waitForState(eventsA, state => state.stage === 'preflop');
  let stateB = await waitForState(eventsB, state => state.stage === 'preflop');
  assert.equal(stateA.viewerId, created.playerId);
  assert.equal(stateB.viewerId, joined.playerId);
  assert.equal(stateA.players.find(player => player.id === created.playerId).holeCards.length, 2);
  assert.deepEqual(stateA.players.find(player => player.id === joined.playerId).holeCards, ['back', 'back']);
  assert.deepEqual(stateB.players.find(player => player.id === created.playerId).holeCards, ['back', 'back']);
  assert.equal(stateB.players.find(player => player.id === joined.playerId).holeCards.length, 2);
  assert.equal(new Set([stateA.stateVersion, stateB.stateVersion]).size, 1);
  assert.equal(eventsA.filter(state => state.stateVersion === stateA.stateVersion).length, 1);
  assert.equal(eventsB.filter(state => state.stateVersion === stateB.stateVersion).length, 1);
  assert.equal(Object.hasOwn(stateA, 'deck'), false);
  assert.equal(Object.hasOwn(stateA, 'deckOrder'), false);

  for (let actionCount = 0; actionCount < 16 && stateA.stage !== 'showdown'; actionCount++) {
    const state = eventsA.at(-1);
    const playerId = state.turnPlayerId;
    const client = playerId === created.playerId ? a : bReconnect;
    const actingState = playerId === created.playerId ? stateA : stateB;
    const player = state.players.find(candidate => candidate.id === playerId);
    const action = player.bet < state.currentBet ? 'player:call' : 'player:check';
    const nextVersion = state.stateVersion;
    const updates = [onceWithTimeout(a, 'game:state', 3000), onceWithTimeout(bReconnect, 'game:state', 3000)];
    const actionPayload = {
      stateVersion: actingState.stateVersion,
      gameId: actingState.gameId,
      handId: actingState.handId,
      actionId: `play-${actionCount}-${nextVersion}`
    };
    const stale = await emitAck(client, action, { ...actionPayload, stateVersion: -1, actionId: `stale-${actionCount}` });
    assert.equal(stale.ok, false);
    const response = await emitAck(client, action, actionPayload);
    assert.equal(response.ok, true, JSON.stringify({ response, actionCount, stateVersion: state.stateVersion, actingStateVersion: actingState.stateVersion, playerId }));
    [stateA, stateB] = await Promise.all(updates);
    assert.ok(stateA.stateVersion > nextVersion);
    assert.ok(stateA.stateVersion >= stateB.stateVersion);
    if (actionCount === 0) {
      const eventCounts = [eventsA.length, eventsB.length];
      const repeated = await emitAck(client, action, actionPayload);
      assert.equal(repeated.duplicate, true);
      await new Promise(resolve => setTimeout(resolve, 20));
      assert.deepEqual([eventsA.length, eventsB.length], eventCounts);
    }
    if (actionCount === 0) {
      bReconnect.disconnect();
      await new Promise(resolve => setTimeout(resolve, 30));
      const resumedClient = await connect();
      const resumed = await emitAck(resumedClient, 'player:reconnect', {
        roomCode: created.roomCode, playerId: joined.playerId, token: joined.token
      });
      assert.equal(resumed.ok, true);
      assert.equal(resumed.state.handId, stateA.handId);
      assert.equal(resumed.state.stateVersion, stateA.stateVersion);
      bReconnect = resumedClient;
      stateB = resumed.state;
      eventsB.push(stateB);
      bReconnect.on('game:state', nextState => eventsB.push(nextState));
    }
  }
  assert.equal(stateA.stage, 'showdown');
  assert.equal(stateA.board.length, 5);
  assert.equal(stateA.players.find(player => player.id === joined.playerId).holeCards.length, 2);
  assert.equal(stateA.winners.length >= 1, true);

  const completedHand = stateA.handId;
  const completedDealer = stateA.dealerId;
  const nextHandEvents = [
    onceWithTimeout(a, 'game:state', 7000),
    onceWithTimeout(bReconnect, 'game:state', 7000)
  ];
  [stateA, stateB] = await Promise.all(nextHandEvents);
  assert.equal(stateA.handId, completedHand + 1);
  assert.notEqual(stateA.dealerId, completedDealer);
  assert.equal(stateB.players.find(player => player.id === joined.playerId).holeCards.length, 2);
  assert.deepEqual(stateB.players.find(player => player.id === created.playerId).holeCards, ['back', 'back']);

  bReconnect.disconnect();
  await new Promise(resolve => setTimeout(resolve, 30));
  const expiredPlayer = room.players.find(player => player.id === joined.playerId);
  expiredPlayer.disconnectedAt = Date.now() - 60_001;
  const lateClient = await connect();
  const expired = await emitAck(lateClient, 'player:reconnect', {
    roomCode: created.roomCode, playerId: joined.playerId, token: joined.token
  });
  assert.equal(expired.ok, false);
});

test('rooms are isolated and server timeout auto-checks an idle player', async t => {
  const { connect, roomManager } = await harness(t);
  const a = await connect();
  const roomA = await emitAck(a, 'room:create', {
    name: 'A', maxPlayers: 2, startingChips: 1000, smallBlind: 10, bigBlind: 20, turnTimeout: 15000
  });
  const other = await connect();
  const roomB = await emitAck(other, 'room:create', {
    name: 'Other', maxPlayers: 2, startingChips: 1000, smallBlind: 10, bigBlind: 20, turnTimeout: 15000
  });
  assert.notEqual(roomA.roomCode, roomB.roomCode);
  assert.equal(roomManager.rooms.size, 2);
  assert.equal(roomManager.get(roomA.roomCode).players.length, 1);
  assert.equal(roomManager.get(roomB.roomCode).players.length, 1);

  const b = await connect();
  const joined = await emitAck(b, 'room:join', { code: roomA.roomCode, name: 'B' });
  const room = roomManager.get(roomA.roomCode);
  room.turnTimeout = 40;
  await emitAck(b, 'room:ready', { ready: true });
  const timeoutEvent = onceWithTimeout(a, 'player:action', 1000);
  assert.equal((await emitAck(a, 'room:start', {})).ok, true);
  const timedOut = await timeoutEvent;
  assert.equal(timedOut.timeout, true);
  assert.equal(roomManager.get(roomB.roomCode).players.length, 1);
  assert.equal(joined.ok, true);
});
