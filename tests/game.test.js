import test from 'node:test';
import assert from 'node:assert/strict';
import Deck from '../server/game/Deck.js';
import { evaluate, compareEvaluations } from '../server/game/HandEvaluator.js';
import Room from '../server/game/Room.js';
import Player from '../server/game/Player.js';

test('deck contains 52 unique cards', () => {
  const deck = new Deck(() => 0.5).shuffle();
  assert.equal(deck.cards.length, 52);
  assert.equal(new Set(deck.cards.map(c => c.code)).size, 52);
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
