import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Deck from '../server/game/Deck.js';
import { evaluate, compareEvaluations } from '../server/game/HandEvaluator.js';
import Room from '../server/game/Room.js';
import Player from '../server/game/Player.js';
import { RANKS, SUITS } from '../server/utils/constants.js';

function makeRoom(count = 2, chips = 1000) {
  const room = new Room({ code: 'ABC123', ownerId: 'p0', maxPlayers: 6, startingChips: chips });
  for (let index = 0; index < count; index++) {
    room.addPlayer(new Player({ id: `p${index}`, name: `P${index}`, bot: index > 0, chips }));
  }
  return room;
}

function card(code) {
  const rank = code[0];
  return { code, rank, suit: code[1] };
}

test('deck contains 52 unique cards', () => {
  const deck = new Deck(max => Math.floor(max / 2)).shuffle();
  assert.equal(deck.cards.length, 52);
  assert.equal(new Set(deck.cards.map(c => c.code)).size, 52);
});

test('all card SVGs exist locally', () => {
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const assets = path.join(projectRoot, 'public', 'assets', 'cards');
  for (const rank of RANKS) {
    for (const suit of SUITS) assert.equal(fs.existsSync(path.join(assets, `${rank}${suit}.svg`)), true);
  }
  assert.equal(fs.existsSync(path.join(assets, 'back.svg')), true);
});

test('all ten poker categories are evaluated', () => {
  const cases = [
    [['T','S'],['J','S'],['Q','S'],['K','S'],['A','S']],
    [['9','H'],['T','H'],['J','H'],['Q','H'],['K','H']],
    [['9','S'],['9','H'],['9','D'],['9','C'],['A','S']],
    [['A','S'],['A','H'],['A','D'],['K','C'],['K','S']],
    [['2','S'],['5','S'],['7','S'],['9','S'],['K','S']],
    [['A','S'],['2','H'],['3','D'],['4','C'],['5','S']],
    [['7','S'],['7','H'],['7','D'],['K','C'],['2','S']],
    [['K','S'],['K','H'],['4','D'],['4','C'],['A','S']],
    [['Q','S'],['Q','H'],['8','D'],['4','C'],['2','S']],
    [['A','S'],['J','H'],['8','D'],['4','C'],['2','S']]
  ];
  const categories = cases.map(c => evaluate(c.map(([rank,suit]) => ({rank,suit,code:`${rank}${suit}`}))).category);
  assert.deepEqual(categories, [9,8,7,6,5,4,3,2,1,0]);
});

test('wheel straight is lower than six-high straight', () => {
  const suits = ['S','H','D','C','S'];
  const wheel = evaluate(['A','2','3','4','5'].map((rank,i) => ({rank,suit:suits[i],code:`${rank}${suits[i]}`})));
  const six = evaluate(['2','3','4','5','6'].map((rank,i) => ({rank,suit:suits[i],code:`${rank}${suits[i]}`})));
  assert.equal(wheel.category, 4);
  assert.equal(compareEvaluations(six, wheel) > 0, true);
});

test('room deals preflop and enforces turn', () => {
  const room = new Room({ code:'ABC123', ownerId:'a', smallBlind:10, bigBlind:20 });
  room.addPlayer(new Player({ id:'a', name:'A', chips:1000 }));
  room.addPlayer(new Player({ id:'b', name:'B', bot:true, chips:1000 }));
  room.start('a');
  assert.equal(room.stage, 'preflop');
  assert.equal(room.players.every(p => p.holeCards.length === 2), true);
  assert.throws(() => room.handleAction('b', 'check'), /Chưa đến lượt/);
});

test('2 through 6 players are dealt two private cards and start at preflop', () => {
  for (let count = 2; count <= 6; count++) {
    const room = makeRoom(count);
    room.start('p0');
    assert.equal(room.stage, 'preflop');
    assert.equal(room.players.filter(player => player.chips > 0).length, count);
    assert.ok(room.players.every(player => player.holeCards.length === 2));
    assert.equal(new Set(room.players.flatMap(player => player.holeCards.map(c => c.code))).size, count * 2);
  }
});

test('all-in raise leaves the big blind a call or fold decision before flop', () => {
  const room = makeRoom(2);
  room.start('p0');
  const smallBlind = room.getCurrent();
  room.handleAction(smallBlind.id, 'allin');
  assert.equal(room.stage, 'preflop');
  const bigBlind = room.getCurrent();
  assert.notEqual(bigBlind.id, smallBlind.id);
  assert.equal(bigBlind.bet, 20);
  assert.throws(() => room.handleAction(bigBlind.id, 'check'), /Không thể nhường/);
  room.handleAction(bigBlind.id, 'fold');
  assert.equal(room.stage, 'showdown');
  assert.equal(room.turnIndex, null);
  assert.equal(room.board.length, 0);
  assert.throws(() => room.handleAction(smallBlind.id, 'check'), /Không trong lượt cược/);
});

test('call against an all-in runs out board and awards the pot', () => {
  const room = makeRoom(2);
  room.start('p0');
  room.handleAction(room.getCurrent().id, 'allin');
  room.handleAction(room.getCurrent().id, 'call');
  assert.equal(room.stage, 'showdown');
  assert.equal(room.board.length, 5);
  assert.equal(room.potResults.reduce((sum, pot) => sum + pot.amount, 0), 2000);
  assert.equal(room.players.reduce((sum, player) => sum + player.chips, 0), 2000);
});

test('side pots evaluate winners independently and conserve all chips', () => {
  const room = makeRoom(3);
  const [a, b, c] = room.players;
  room.board = ['2S', '3H', '7D', '8C', 'JS'].map(card);
  a.holeCards = ['AS', 'AH'].map(card);
  b.holeCards = ['KS', 'KH'].map(card);
  c.holeCards = ['QS', 'QH'].map(card);
  a.chips = 900; b.chips = 700; c.chips = 700;
  a.contributed = 100; b.contributed = 300; c.contributed = 300;
  room.stage = 'river';
  room.finishHand();
  assert.deepEqual(room.potResults.map(pot => pot.amount), [300, 400]);
  assert.deepEqual(room.potResults.map(pot => pot.winners), [['p0'], ['p1']]);
  assert.deepEqual(room.potResults.map(pot => Object.values(pot.payouts).reduce((sum, n) => sum + n, 0)), [300, 400]);
  assert.deepEqual(room.players.map(player => player.chips), [1200, 1100, 700]);
  assert.equal(room.players.reduce((sum, player) => sum + player.chips, 0), 3000);
});

test('split pots award ties and return uncalled excess', () => {
  const room = makeRoom(3);
  const [a, b, c] = room.players;
  room.board = ['TS', 'JS', 'QS', 'KS', 'AS'].map(card);
  a.holeCards = ['2C', '3D'].map(card);
  b.holeCards = ['4C', '5D'].map(card);
  c.holeCards = ['6C', '7D'].map(card);
  a.chips = 999; b.chips = 999; c.chips = 999;
  a.contributed = 1; b.contributed = 1; c.contributed = 1;
  c.folded = true;
  room.stage = 'river';
  room.finishHand();
  assert.deepEqual(room.potResults[0].winners, ['p0', 'p1']);
  assert.deepEqual(room.players.map(player => player.chips), [1001, 1000, 999]);

  const refund = makeRoom(2);
  refund.players[0].chips = 700;
  refund.players[1].chips = 900;
  refund.players[0].contributed = 300;
  refund.players[1].contributed = 100;
  refund.players[0].holeCards = ['AS', 'AH'].map(card);
  refund.players[1].holeCards = ['KS', 'KH'].map(card);
  refund.board = ['2S', '3H', '7D', '8C', 'JS'].map(card);
  refund.stage = 'river';
  refund.finishHand([refund.players[0]]);
  assert.equal(refund.players[0].chips, 1100);
  assert.equal(refund.players[1].chips, 900);
});

test('short all-in does not reopen raising for players who already acted', () => {
  const room = makeRoom(3);
  room.start('p0');
  room.stage = 'flop';
  room.board = ['2S', '3H', '7D'].map(card);
  room.players.forEach(player => { player.bet = 0; player.contributed = 0; });
  room.currentBet = 0;
  room.pendingActions = new Set(room.players.map(player => player.id));
  room.raiseRights = new Set(room.players.map(player => player.id));
  room.turnIndex = 1;
  room.handleAction('p1', 'raise', 100);
  room.handleAction('p2', 'call');
  room.players[0].chips = 105;
  room.handleAction('p0', 'allin');
  assert.equal(room.getCurrent().id, 'p1');
  assert.equal(room.raiseRights.has('p1'), false);
  assert.throws(() => room.handleAction('p1', 'raise', 150), /Quyền tố chưa được mở lại/);
});

test('duplicate action ids are idempotent and leaving a live hand keeps indexes stable', () => {
  const room = makeRoom(3);
  room.start('p0');
  const actor = room.getCurrent();
  const metadata = { actionId: 'once-only', stateVersion: room.stateVersion };
  room.handleAction(actor.id, actor.bet < room.currentBet ? 'call' : 'check', 0, metadata);
  const afterFirst = room.players.map(player => ({ chips: player.chips, bet: player.bet }));
  const duplicate = room.handleAction(actor.id, 'fold', 0, metadata);
  assert.equal(duplicate.duplicate, true);
  assert.deepEqual(room.players.map(player => ({ chips: player.chips, bet: player.bet })), afterFirst);

  const leaving = room.players.find(player => player.id === 'p1');
  room.removePlayer(leaving.id);
  assert.equal(room.players.length, 3);
  assert.equal(leaving.leaveAfterHand, true);
  assert.equal(room.ownerId, 'p0');
  assert.ok(room.turnIndex == null || room.players[room.turnIndex] === room.getCurrent());
});

test('ready is required, dealer rotates, and game ends below two funded players', () => {
  const room = makeRoom(2);
  room.players[1].bot = false;
  room.players[1].ready = false;
  assert.throws(() => room.start('p0'), /Tất cả người chơi phải kết nối và sẵn sàng/);
  room.players[1].ready = true;
  room.start('p0');
  const firstDealer = room.dealerIndex;
  while (room.stage !== 'showdown') {
    const player = room.getCurrent();
    room.handleAction(player.id, player.bet < room.currentBet ? 'call' : 'check');
  }
  assert.equal(room.turnIndex, null);
  room.nextHand();
  assert.notEqual(room.dealerIndex, firstDealer);
  room.players[1].chips = 0;
  room.nextHand();
  assert.equal(room.stage, 'gameover');
  assert.equal(room.turnIndex, null);
  room.start('p0');
  assert.equal(room.stage, 'preflop');
  assert.deepEqual(room.players.map(player => player.chips + player.contributed), [1000, 1000]);
});

test('dealer, small blind, big blind, and owner transfer follow the seated players', () => {
  const room = makeRoom(3);
  room.start('p0');
  assert.equal(room.players[room.dealerIndex].id, 'p0');
  assert.equal(room.smallBlindId, 'p1');
  assert.equal(room.bigBlindId, 'p2');
  while (room.stage !== 'showdown') {
    const player = room.getCurrent();
    room.handleAction(player.id, player.bet < room.currentBet ? 'call' : 'check');
  }
  room.nextHand();
  assert.equal(room.players[room.dealerIndex].id, 'p1');
  room.stage = 'waiting';
  room.started = false;
  room.players.find(player => player.id === 'p1').bot = false;
  room.removePlayer('p0');
  assert.equal(room.ownerId, 'p1');
});

test('one thousand complete hands conserve chips', () => {
  const room = makeRoom(2, 1000);
  const board = ['TS', 'JS', 'QS', 'KS', 'AS'].map(card);
  const holeCards = [['2C', '3D'], ['4C', '5D']].map(hand => hand.map(card));
  room.start('p0');
  let hands = 0;
  while (hands < 1000) {
    for (let index = 0; index < 2; index++) {
      room.players[index].holeCards = holeCards[index];
    }
    const remaining = new Deck().cards.filter(item =>
      ![...board, ...holeCards.flat()].some(used => used.code === item.code));
    room.deck.cards = [...remaining, ...board.slice().reverse()];
    while (room.stage !== 'showdown' && room.stage !== 'gameover') {
      const player = room.getCurrent();
      room.handleAction(player.id, player.bet < room.currentBet ? 'call' : 'check');
    }
    assert.equal(room.stage, 'showdown');
    assert.equal(room.players.reduce((sum, player) => sum + player.chips, 0), 2000);
    hands++;
    if (hands < 1000) room.nextHand();
  }
  assert.equal(hands, 1000);
});
