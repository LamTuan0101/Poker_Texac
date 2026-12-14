import Deck from './Deck.js';
import Player from './Player.js';
import PotManager from './PotManager.js';
import { evaluate, compareEvaluations } from './HandEvaluator.js';

const STAGES = ['preflop', 'flop', 'turn', 'river', 'showdown'];

export default class Room {
  constructor({ code, ownerId, maxPlayers = 6, startingChips = 1000, smallBlind = 10, bigBlind = 20, turnTimeout = 30000 }) {
    this.code = code;
    this.ownerId = ownerId;
    this.maxPlayers = maxPlayers;
    this.startingChips = startingChips;
    this.smallBlind = smallBlind;
    this.bigBlind = bigBlind;
    this.turnTimeout = turnTimeout;
    this.password = null;
    this.players = [];
    this.botsEnabled = false;
    this.started = false;
    this.gameId = 0;
    this.handId = 0;
    this.stateVersion = 0;
    this.stage = 'waiting';
    this.board = [];
    this.pot = new PotManager();
    this.dealerIndex = 0;
    this.turnIndex = null;
    this.minRaise = bigBlind;
    this.lastRaise = bigBlind;
    this.acted = new Set();
    this.timeout = null;
  }

  addPlayer(player) {
    if (this.players.length >= this.maxPlayers) throw new Error('Phòng đã đầy');
    if (this.players.some(p => p.id === player.id)) throw new Error('Người chơi đã ở trong phòng');
    player.seat = this.players.length;
    player.chips = this.startingChips;
    this.players.push(player);
    if (!this.ownerId) this.ownerId = player.id;
    this.bump();
  }

  removePlayer(id) {
    const index = this.players.findIndex(p => p.id === id);
    if (index === -1) return;
    this.players.splice(index, 1);
    this.players.forEach((p, seat) => p.seat = seat);
    if (this.ownerId === id) this.ownerId = this.players.find(p => !p.bot)?.id || this.players[0]?.id || null;
    this.bump();
  }

  bump() { this.stateVersion++; }

  publicState(viewerId = null) {
    return {
      code: this.code,
      ownerId: this.ownerId,
      maxPlayers: this.maxPlayers,
      startingChips: this.startingChips,
      smallBlind: this.smallBlind,
      bigBlind: this.bigBlind,
      turnTimeout: this.turnTimeout,
      players: this.players.map(p => ({
        id: p.id, name: p.name, avatar: p.avatar, seat: p.seat, ready: p.ready,
        bot: p.bot, connected: p.connected, chips: p.chips, folded: p.folded,
        allIn: p.allIn, bet: p.bet, lastAction: p.lastAction,
        holeCards: viewerId === p.id ? p.holeCards.map(c => c.code) : (p.holeCards.length ? ['back', 'back'] : [])
      })),
      started: this.started,
      gameId: this.gameId,
      handId: this.handId,
      stateVersion: this.stateVersion,
      stage: this.stage,
      board: this.board.map(c => c.code),
      pot: this.pot.total + this.players.reduce((sum, p) => sum + p.bet, 0),
      turnPlayerId: this.turnIndex == null ? null : this.players[this.turnIndex]?.id,
      minRaise: this.minRaise
    };
  }

  start(ownerId) {
    if (ownerId !== this.ownerId) throw new Error('Chỉ chủ phòng có thể bắt đầu');
    const real = this.players.filter(p => !p.bot);
    if (real.length < 2 && this.players.length < 2) throw new Error('Cần ít nhất 2 người chơi');
    if (this.started) throw new Error('Ván đang diễn ra');
    this.started = true;
    this.gameId++;
    this.nextHand();
  }

  nextHand() {
    clearTimeout(this.timeout);
    this.handId++;
    this.stateVersion++;
    this.stage = 'preflop';
    this.board = [];
    this.pot.reset();
    this.acted.clear();
    this.deck = new Deck().shuffle();
    const active = this.players.filter(p => p.chips > 0);
    active.forEach(p => { p.folded = false; p.allIn = false; p.bet = 0; p.contributed = 0; p.holeCards = []; p.lastAction = ''; });
    this.players.filter(p => p.chips <= 0).forEach(p => p.folded = true);
    if (active.length < 2) { this.stage = 'gameover'; return; }
    this.dealerIndex = this.dealerIndex % active.length;
    for (let round = 0; round < 2; round++) {
      for (const p of active) p.holeCards.push(this.deck.draw());
    }
    this.postBlinds(active);
  }

  postBlinds(active) {
    if (active.length === 2) {
      this.dealerIndex = this.handId === 1 ? 0 : (this.dealerIndex + 1) % 2;
      this.turnIndex = this.players.indexOf(active[(this.dealerIndex + 1) % active.length]);
    } else {
      this.dealerIndex = this.handId === 1 ? 0 : (this.dealerIndex + 1) % active.length;
      this.turnIndex = this.players.indexOf(active[(this.dealerIndex + 1) % active.length]);
    }
    const sbIndex = active.length === 2
      ? active.indexOf(this.players[this.dealerIndex])
      : (this.dealerIndex + 1) % active.length;
    const bbIndex = active.length === 2
      ? (sbIndex + 1) % active.length
      : (this.dealerIndex + 2) % active.length;
    this.postBet(active[sbIndex], Math.min(this.smallBlind, active[sbIndex].chips), 'SB');
    this.postBet(active[bbIndex], Math.min(this.bigBlind, active[bbIndex].chips), 'BB');
    this.lastRaise = this.bigBlind;
    this.minRaise = this.bigBlind;
    this.turnIndex = active.length === 2
      ? this.players.indexOf(active[sbIndex])
      : this.players.indexOf(active[(bbIndex + 1) % active.length]);
  }

  postBet(player, amount, action) {
    player.chips -= amount;
    player.bet += amount;
    player.contributed += amount;
    player.lastAction = action;
    if (player.chips === 0) player.allIn = true;
  }

  getCurrent() { return this.turnIndex == null ? null : this.players[this.turnIndex]; }

  getHighBet() { return Math.max(0, ...this.players.map(p => p.bet)); }

  isBettingComplete() {
    const eligible = this.players.filter(p => p.chips > 0 && !p.folded);
    if (eligible.length <= 1) return true;
    const high = this.getHighBet();
    return eligible.every(p => p.bet === high) && eligible.every(p => this.acted.has(p.id));
  }

  handleAction(playerId, action, amount = 0) {
    const player = this.players.find(p => p.id === playerId);
    if (!player) throw new Error('Người chơi không tồn tại');
    if (this.stage === 'waiting' || this.stage === 'showdown' || this.stage === 'gameover') throw new Error('Không trong lượt cược');
    if (!this.getCurrent() || this.getCurrent().id !== playerId) throw new Error('Chưa đến lượt người chơi');
    if (player.folded || player.allIn) throw new Error('Người chơi không thể hành động');
    const high = this.getHighBet();
    const toCall = high - player.bet;

    if (action === 'fold') {
      player.folded = true;
      player.lastAction = 'Bỏ bài';
    } else if (action === 'check') {
      if (toCall !== 0) throw new Error('Không thể nhường lượt');
      player.lastAction = 'Nhường';
    } else if (action === 'call') {
      const paid = Math.min(toCall, player.chips);
      player.chips -= paid;
      player.bet += paid;
      player.contributed += paid;
      player.lastAction = paid === toCall ? 'Theo' : 'All-in';
      if (player.chips === 0) player.allIn = true;
    } else if (action === 'raise' || action === 'bet') {
      if (!Number.isInteger(amount) || amount < 1) throw new Error('Số chip không hợp lệ');
      const target = amount;
      if (target > player.chips + player.bet) throw new Error('Không đủ chip');
      const paid = target - player.bet;
      if (paid <= 0) throw new Error('Cược phải lớn hơn mức hiện tại');
      if (target - high < this.minRaise && player.chips > paid) throw new Error(`Tăng cược tối thiểu là ${this.minRaise}`);
      player.chips -= paid;
      player.bet = target;
      player.contributed += paid;
      this.lastRaise = target - high;
      this.minRaise = Math.max(this.bigBlind, this.lastRaise);
      this.acted.clear();
      player.lastAction = player.chips === 0 ? 'All-in' : 'Tố';
      if (player.chips === 0) player.allIn = true;
    } else if (action === 'allin') {
      const paid = player.chips;
      player.bet += paid;
      player.contributed += paid;
      player.chips = 0;
      player.allIn = true;
      player.lastAction = 'All-in';
      const increase = player.bet - high;
      if (increase >= this.minRaise) this.minRaise = increase;
      this.acted.clear();
    } else {
      throw new Error('Hành động không hợp lệ');
    }
    this.acted.add(playerId);
    this.bump();
    this.advanceAfterAction();
  }

  advanceAfterAction() {
    const remaining = this.players.filter(p => !p.folded);
    if (remaining.length === 1) {
      this.finishHand([remaining[0]]);
      return;
    }
    if (this.isBettingComplete()) {
      this.players.filter(p => !p.folded).forEach(p => p.bet = p.bet);
      this.openNextStreet();
      return;
    }
    this.advanceTurn();
  }

  advanceTurn() {
    for (let i = 1; i <= this.players.length; i++) {
      const next = (this.turnIndex + i) % this.players.length;
      const p = this.players[next];
      if (!p.folded && !p.allIn && p.chips >= 0) {
        this.turnIndex = next;
        break;
      }
    }
  }

  openNextStreet() {
    const activeBets = this.players.map(p => p.bet);
    this.pot.calculateContributions(this.players);
    this.players.forEach(p => p.bet = 0);
    this.acted.clear();
    this.minRaise = this.bigBlind;
    if (this.stage === 'preflop') {
      this.stage = 'flop';
      this.board.push(this.deck.draw(), this.deck.draw(), this.deck.draw());
    } else if (this.stage === 'flop') {
      this.stage = 'turn';
      this.board.push(this.deck.draw());
    } else if (this.stage === 'turn') {
      this.stage = 'river';
      this.board.push(this.deck.draw());
    } else if (this.stage === 'river') {
      this.stage = 'showdown';
      this.finishHand();
      return;
    }
    const eligible = this.players.filter(p => !p.folded);
    let current = (this.dealerIndex + 1) % this.players.length;
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[(current + i) % this.players.length];
      if (!p.folded && !p.allIn) { this.turnIndex = this.players.indexOf(p); break; }
    }
  }

  finishHand(forcedWinners = null) {
    clearTimeout(this.timeout);
    this.stage = 'showdown';
    this.pot.calculateContributions(this.players);
    const contenders = this.players.filter(p => !p.folded);
    let winners = forcedWinners;
    if (!winners) {
      let best = null;
      winners = [];
      for (const player of contenders) {
        const result = evaluate([...player.holeCards, ...this.board]);
        player.handResult = result;
        if (!best || compareEvaluations(result, best) > 0) { best = result; winners = [player]; }
        else if (compareEvaluations(result, best) === 0) winners.push(player);
      }
    }
    for (const pot of this.pot.pots) {
      const eligible = winners.filter(p => pot.eligible.has(p.id));
      if (!eligible.length) continue;
      const share = Math.floor(pot.amount / eligible.length);
      eligible.forEach(p => p.chips += share);
      const remainder = pot.amount - share * eligible.length;
      if (remainder) eligible[0].chips += remainder;
    }
    this.winners = winners.map(p => p.id);
    winners.forEach(p => p.lastAction = 'Thắng');
    this.stage = 'showdown';
    this.bump();
  }

  addBot(name = 'Bot') {
    if (this.players.length >= this.maxPlayers) throw new Error('Phòng đã đầy');
    const id = `bot-${Date.now()}-${this.players.length}`;
    this.addPlayer(new Player({ id, name, bot: true, chips: this.startingChips }));
  }
}
