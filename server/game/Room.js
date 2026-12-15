import Deck from './Deck.js';
import Player from './Player.js';
import PotManager from './PotManager.js';
import { evaluate, compareEvaluations } from './HandEvaluator.js';

const ACTIONS = new Set(['fold', 'check', 'call', 'raise', 'bet', 'allin']);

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
    this.started = false;
    this.gameId = 0;
    this.handId = 0;
    this.stateVersion = 0;
    this.stage = 'waiting';
    this.board = [];
    this.pot = new PotManager();
    this.potResults = [];
    this.dealerIndex = -1;
    this.turnIndex = null;
    this.smallBlindId = null;
    this.bigBlindId = null;
    this.currentBet = 0;
    this.minRaise = bigBlind;
    this.pendingActions = new Set();
    this.raiseRights = new Set();
    this.actionIds = new Map();
    this.timeout = null;
    this.botTimer = null;
    this.nextHandTimer = null;
    this.turnDeadlineAt = null;
    this.winners = [];
  }

  addPlayer(player) {
    if (this.players.length >= this.maxPlayers) throw new Error('Phòng đã đầy');
    if (this.players.some(p => p.id === player.id)) throw new Error('Người chơi đã ở trong phòng');
    player.seat = this.players.length;
    player.chips = this.startingChips;
    player.ready = this.players.length === 0 || player.bot;
    this.players.push(player);
    if (!this.ownerId) this.ownerId = player.id;
    this.bump();
  }

  removePlayer(id) {
    const index = this.players.findIndex(p => p.id === id);
    if (index === -1) return;
    if (this.started && !['waiting', 'showdown', 'gameover'].includes(this.stage)) {
      const player = this.players[index];
      player.connected = false;
      player.leaveAfterHand = true;
      player.folded = true;
      player.lastAction = 'Rời bàn';
      player.reconnectToken = null;
      this.pendingActions.delete(id);
      this.raiseRights.delete(id);
      this.transferOwner(id);
      if (this.getCurrent()?.id === id) this.advanceAfterAction();
      this.bump();
      return;
    }
    this.players.splice(index, 1);
    this.players.forEach((player, seat) => { player.seat = seat; });
    if (this.dealerIndex >= index) this.dealerIndex--;
    if (this.turnIndex === index) this.turnIndex = null;
    else if (this.turnIndex > index) this.turnIndex--;
    this.transferOwner(id);
    this.bump();
  }

  transferOwner(leavingId) {
    if (this.ownerId === leavingId) {
      this.ownerId = this.players.find(p => p.id !== leavingId && !p.bot)?.id
        || this.players.find(p => p.id !== leavingId)?.id || null;
    }
  }

  bump() { this.stateVersion++; }

  totalContributions() {
    return this.players.reduce((sum, player) => sum + player.contributed, 0);
  }

  publicState(viewerId = null) {
    const revealed = this.stage === 'showdown';
    return {
      code: this.code,
      viewerId,
      ownerId: this.ownerId,
      maxPlayers: this.maxPlayers,
      startingChips: this.startingChips,
      smallBlind: this.smallBlind,
      bigBlind: this.bigBlind,
      turnTimeout: this.turnTimeout,
      turnDeadlineAt: this.turnDeadlineAt,
      players: this.players.map(player => ({
        id: player.id,
        name: player.name,
        avatar: player.avatar,
        seat: player.seat,
        ready: player.ready,
        bot: player.bot,
        connected: player.connected,
        chips: player.chips,
        folded: player.folded,
        allIn: player.allIn,
        bet: player.bet,
        lastAction: player.lastAction,
        holeCards: player.id === viewerId || (revealed && !player.folded && player.revealed)
          ? player.holeCards.map(card => card.code)
          : player.holeCards.length ? ['back', 'back'] : [],
        handResult: revealed && !player.folded ? player.handResult : null
      })),
      started: this.started,
      gameId: this.gameId,
      handId: this.handId,
      stateVersion: this.stateVersion,
      stage: this.stage,
      board: this.board.map(card => card.code),
      pot: this.stage === 'showdown' || this.stage === 'gameover' ? 0 : this.totalContributions(),
      pots: this.potResults.map(pot => ({
        amount: pot.amount,
        eligible: [...pot.eligible],
        winners: [...pot.winners],
        handName: pot.handName,
        payouts: { ...pot.payouts }
      })),
      winners: [...this.winners],
      dealerId: this.players[this.dealerIndex]?.id ?? null,
      smallBlindId: this.smallBlindId,
      bigBlindId: this.bigBlindId,
      turnPlayerId: this.turnIndex == null ? null : this.players[this.turnIndex]?.id ?? null,
      currentBet: this.currentBet,
      minRaise: this.minRaise,
      canRaise: viewerId ? this.raiseRights.has(viewerId) : false
    };
  }

  start(ownerId) {
    if (ownerId !== this.ownerId) throw new Error('Chỉ chủ phòng có thể bắt đầu');
    const replay = this.stage === 'gameover';
    if (this.started && !replay) throw new Error('Ván đang diễn ra');
    const activeCount = this.players.filter(player => !player.leaveAfterHand && (replay || player.chips > 0)).length;
    if (activeCount < 2) throw new Error('Cần ít nhất 2 người chơi');
    if (this.players.some(player => !player.bot && (!player.ready || !player.connected))) {
      throw new Error('Tất cả người chơi phải kết nối và sẵn sàng');
    }
    if (replay) {
      for (const player of this.players) {
        player.chips = this.startingChips;
        player.ready = player.bot || player.ready;
      }
    }
    this.started = true;
    this.gameId++;
    this.handId = 0;
    this.dealerIndex = -1;
    this.stage = 'waiting';
    this.nextHand();
  }

  nextHand() {
    clearTimeout(this.timeout);
    clearTimeout(this.nextHandTimer);
    this.timeout = null;
    this.nextHandTimer = null;
    this.turnDeadlineAt = null;
    if (this.stage === 'gameover') return;

    this.removeDepartedPlayers();
    const active = this.players.filter(player => player.chips > 0);
    if (active.length < 2) {
      this.stage = 'gameover';
      this.turnIndex = null;
      this.pendingActions.clear();
      this.bump();
      return;
    }

    this.handId++;
    this.stateVersion++;
    this.stage = 'preflop';
    this.board = [];
    this.pot.reset();
    this.potResults = [];
    this.winners = [];
    this.pendingActions.clear();
    this.raiseRights.clear();
    this.currentBet = 0;
    this.minRaise = this.bigBlind;
    this.deck = new Deck().shuffle();
    for (const player of this.players) {
      player.folded = player.chips <= 0;
      player.allIn = false;
      player.bet = 0;
      player.contributed = 0;
      player.holeCards = [];
      player.handResult = null;
      player.revealed = false;
      player.lastAction = '';
      player.leaveAfterHand = false;
    }
    const dealerPlayer = this.players[this.dealerIndex];
    const priorDealerId = dealerPlayer?.id;
    let nextDealer = priorDealerId
      ? (this.players.findIndex(player => player.id === priorDealerId) + 1) % this.players.length
      : 0;
    for (let offset = 0; offset < this.players.length; offset++) {
      const index = (nextDealer + offset) % this.players.length;
      if (!this.players[index].folded) { nextDealer = index; break; }
    }
    this.dealerIndex = nextDealer;

    const dealerInActive = active.indexOf(this.players[this.dealerIndex]);
    const firstDeal = active.length === 2 ? dealerInActive : (dealerInActive + 1) % active.length;
    for (let round = 0; round < 2; round++) {
      for (let offset = 0; offset < active.length; offset++) {
        const player = active[(firstDeal + offset) % active.length];
        player.holeCards.push(this.deck.draw());
      }
    }
    this.postBlinds(active);
  }

  postBlinds(active) {
    const dealerInActive = active.findIndex(player => player.id === this.players[this.dealerIndex].id);
    const smallBlindIndex = active.length === 2 ? dealerInActive : (dealerInActive + 1) % active.length;
    const bigBlindIndex = (smallBlindIndex + 1) % active.length;
    const smallBlind = active[smallBlindIndex];
    const bigBlind = active[bigBlindIndex];
    this.smallBlindId = smallBlind.id;
    this.bigBlindId = bigBlind.id;
    this.postBet(smallBlind, Math.min(this.smallBlind, smallBlind.chips), 'SB');
    this.postBet(bigBlind, Math.min(this.bigBlind, bigBlind.chips), 'BB');
    this.currentBet = Math.max(smallBlind.bet, bigBlind.bet);
    this.minRaise = this.bigBlind;
    for (const player of active) {
      if (!player.folded && !player.allIn) {
        this.pendingActions.add(player.id);
        this.raiseRights.add(player.id);
      }
    }
    const firstToAct = active.length === 2
      ? active[dealerInActive]
      : active[(bigBlindIndex + 1) % active.length];
    this.turnIndex = this.players.indexOf(firstToAct);
    this.normalizeTurnAndAdvance();
  }

  postBet(player, amount, action) {
    player.chips -= amount;
    player.bet += amount;
    player.contributed += amount;
    player.lastAction = action;
    player.allIn = player.chips === 0;
  }

  getCurrent() { return this.turnIndex == null ? null : this.players[this.turnIndex] ?? null; }
  getHighBet() { return this.currentBet; }

  isBettingComplete() {
    if (this.players.filter(player => !player.folded).length <= 1) return true;
    const pending = this.players.filter(player => this.pendingActions.has(player.id)
      && !player.folded && !player.allIn && player.chips > 0);
    if (pending.length > 0) return false;
    const actionable = this.players.filter(player => !player.folded && !player.allIn && player.chips > 0);
    if (actionable.length <= 1) {
      return actionable.length === 0 || actionable[0].bet >= this.currentBet;
    }
    return actionable.every(player => player.bet >= this.currentBet);
  }

  handleAction(playerId, action, amount = 0, metadata = {}) {
    const actionKey = metadata.actionId ? `${playerId}:${metadata.actionId}` : null;
    if (actionKey && this.actionIds.has(actionKey)) return { ...this.actionIds.get(actionKey), duplicate: true };
    if (metadata.gameId != null && metadata.gameId !== this.gameId) throw new Error('Phiên game đã thay đổi');
    if (metadata.handId != null && metadata.handId !== this.handId) throw new Error('Ván bài đã thay đổi');
    if (metadata.stateVersion != null && metadata.stateVersion !== this.stateVersion) {
      throw new Error('Trạng thái đã thay đổi, hãy đồng bộ lại');
    }
    if (!ACTIONS.has(action) || ['waiting', 'showdown', 'gameover'].includes(this.stage)) {
      throw new Error('Không trong lượt cược');
    }
    const player = this.players.find(candidate => candidate.id === playerId);
    if (!player) throw new Error('Người chơi không tồn tại');
    if (this.getCurrent()?.id !== playerId) throw new Error('Chưa đến lượt người chơi');
    if (player.folded || player.allIn || player.chips <= 0) throw new Error('Người chơi không thể hành động');
    if (!this.pendingActions.has(playerId)) throw new Error('Người chơi đã hành động trong vòng này');

    const toCall = Math.max(0, this.currentBet - player.bet);
    if (action === 'fold') {
      player.folded = true;
      player.lastAction = 'Bỏ bài';
    } else if (action === 'check') {
      if (toCall > 0) throw new Error('Không thể nhường lượt');
      player.lastAction = 'Nhường';
    } else if (action === 'call') {
      const paid = Math.min(toCall, player.chips);
      this.pay(player, paid);
      player.lastAction = player.chips === 0 ? 'All-in' : 'Theo';
    } else if (action === 'raise' || action === 'bet') {
      this.raise(player, amount);
    } else if (action === 'allin') {
      const target = player.bet + player.chips;
      if (target <= this.currentBet) {
        this.pay(player, player.chips);
        player.lastAction = 'All-in';
      } else {
        this.raise(player, target, true);
      }
    }

    this.pendingActions.delete(playerId);
    this.raiseRights.delete(playerId);
    this.bump();
    if (actionKey) {
      const response = { ok: true, stateVersion: this.stateVersion };
      this.actionIds.set(actionKey, response);
      if (this.actionIds.size > 256) this.actionIds.delete(this.actionIds.keys().next().value);
    }
    this.advanceAfterAction();
    return { ok: true, stateVersion: this.stateVersion };
  }

  pay(player, amount) {
    player.chips -= amount;
    player.bet += amount;
    player.contributed += amount;
    player.allIn = player.chips === 0;
  }

  raise(player, targetBet, allIn = false) {
    if (!Number.isInteger(targetBet) || targetBet <= player.bet) throw new Error('Số chip không hợp lệ');
    const maximum = player.bet + player.chips;
    if (targetBet > maximum) throw new Error('Không đủ chip');
    const increase = targetBet - this.currentBet;
    if (increase <= 0) throw new Error('Cược phải lớn hơn mức hiện tại');
    if (!this.raiseRights.has(player.id)) throw new Error('Quyền tố chưa được mở lại');
    if (increase < this.minRaise && !(allIn && targetBet === maximum)) {
      throw new Error(`Tăng cược tối thiểu là ${this.minRaise}`);
    }

    const oldHigh = this.currentBet;
    this.pay(player, targetBet - player.bet);
    this.currentBet = targetBet;
    player.lastAction = player.chips === 0 ? 'All-in' : 'Tố';
    if (player.chips === 0) player.allIn = true;

    if (increase >= this.minRaise) {
      this.minRaise = increase;
      this.pendingActions = new Set(this.players
        .filter(candidate => candidate.id !== player.id && !candidate.folded && !candidate.allIn && candidate.chips > 0)
        .map(candidate => candidate.id));
      this.raiseRights = new Set(this.pendingActions);
    } else {
      this.pendingActions = new Set([...this.pendingActions].filter(id => id !== player.id));
      for (const candidate of this.players) {
        if (!candidate.folded && !candidate.allIn && candidate.chips > 0 && candidate.bet < this.currentBet) {
          this.pendingActions.add(candidate.id);
        }
      }
    }
    if (this.currentBet < oldHigh) throw new Error('Mức cược không hợp lệ');
  }

  advanceAfterAction() {
    const contenders = this.players.filter(player => !player.folded);
    if (contenders.length === 1) {
      this.finishHand([contenders[0]]);
      return;
    }
    this.normalizeTurnAndAdvance();
  }

  normalizeTurnAndAdvance() {
    const contenders = this.players.filter(player => !player.folded);
    if (contenders.length <= 1) {
      if (contenders.length === 1) this.finishHand(contenders);
      return;
    }
    if (this.getCurrent() && this.pendingActions.has(this.getCurrent().id)) return;
    if (this.isBettingComplete()) {
      this.openNextStreet();
      return;
    }
    const actionable = this.players.filter(player => !player.folded && !player.allIn && player.chips > 0);
    if (actionable.length <= 1 && (actionable.length === 0 || actionable[0].bet >= this.currentBet)) {
      this.pendingActions.clear();
      this.openNextStreet();
      return;
    }
    const next = this.findNextPending(this.turnIndex);
    if (next === -1) {
      this.openNextStreet();
      return;
    }
    this.turnIndex = next;
  }

  findNextPending(fromIndex) {
    for (let offset = 1; offset <= this.players.length; offset++) {
      const index = (fromIndex + offset + this.players.length) % this.players.length;
      const player = this.players[index];
      if (player && this.pendingActions.has(player.id) && !player.folded && !player.allIn && player.chips > 0) return index;
    }
    return -1;
  }

  openNextStreet() {
    if (this.stage === 'river') {
      this.finishHand();
      return;
    }
    this.players.forEach(player => { player.bet = 0; });
    this.currentBet = 0;
    this.pendingActions.clear();
    this.raiseRights.clear();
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
    }
    for (const player of this.players) {
      if (!player.folded && !player.allIn && player.chips > 0) {
        this.pendingActions.add(player.id);
        this.raiseRights.add(player.id);
      }
    }
    let next = -1;
    for (let offset = 1; offset <= this.players.length; offset++) {
      const index = (this.dealerIndex + offset) % this.players.length;
      if (this.pendingActions.has(this.players[index]?.id)) { next = index; break; }
    }
    this.turnIndex = next;
    this.bump();
    if (this.pendingActions.size === 0 || this.players.filter(p => !p.folded && !p.allIn && p.chips > 0).length <= 1) {
      this.pendingActions.clear();
      this.openNextStreet();
    }
  }

  finishHand(forcedWinners = null) {
    if (this.stage === 'showdown' || this.stage === 'gameover') return;
    clearTimeout(this.timeout);
    this.timeout = null;
    this.turnDeadlineAt = null;
    const contenders = this.players.filter(player => !player.folded);
    if (contenders.length === 0) throw new Error('Ván bài không có người chơi hợp lệ');

    this.pot.refundUncalled(this.players);
    this.pot.calculateContributions(this.players);
    const evaluated = new Map();
    if (!forcedWinners) {
      for (const player of contenders) {
        player.handResult = evaluate([...player.holeCards, ...this.board]);
        player.revealed = true;
        evaluated.set(player.id, player.handResult);
      }
    }

    this.potResults = this.pot.pots.map((pot, index) => {
      let eligible = contenders.filter(player => pot.eligible.has(player.id));
      if (!eligible.length) eligible = contenders;
      let winners = forcedWinners ? eligible.filter(player => forcedWinners.includes(player)) : [];
      if (!forcedWinners) {
        let best = null;
        for (const player of eligible) {
          const result = evaluated.get(player.id);
          const comparison = best ? compareEvaluations(result, best) : 1;
          if (comparison > 0) { best = result; winners = [player]; }
          else if (comparison === 0) winners.push(player);
        }
      }
      winners = this.orderWinners(winners);
      const amountPerWinner = Math.floor(pot.amount / winners.length);
      const remainder = pot.amount % winners.length;
      const payouts = {};
      winners.forEach((player, winnerIndex) => {
        const payout = amountPerWinner + (winnerIndex < remainder ? 1 : 0);
        player.chips += payout;
        payouts[player.id] = payout;
      });
      return {
        index,
        amount: pot.amount,
        eligible: new Set(eligible.map(player => player.id)),
        winners: winners.map(player => player.id),
        handName: winners.map(player => player.handResult?.name).filter(Boolean).join(' / ') || null,
        payouts
      };
    });

    this.winners = [...new Set(this.potResults.flatMap(pot => pot.winners))];
    this.winners.forEach(id => {
      const player = this.players.find(candidate => candidate.id === id);
      if (player) player.lastAction = 'Thắng';
    });
    this.players.forEach(player => { player.bet = 0; });
    this.pot.reset();
    this.stage = 'showdown';
    this.turnIndex = null;
    this.pendingActions.clear();
    this.raiseRights.clear();
    this.bump();
  }

  orderWinners(winners) {
    return winners.sort((a, b) => {
      const aDistance = (a.seat - this.dealerIndex + this.players.length) % this.players.length || this.players.length;
      const bDistance = (b.seat - this.dealerIndex + this.players.length) % this.players.length || this.players.length;
      return aDistance - bDistance;
    });
  }

  removeDepartedPlayers() {
    const leaving = this.players.filter(player => player.leaveAfterHand).map(player => player.id);
    leaving.forEach(id => {
      const index = this.players.findIndex(player => player.id === id);
      if (index !== -1) {
        this.players.splice(index, 1);
        if (this.dealerIndex >= index) this.dealerIndex--;
      }
    });
    this.players.forEach((player, seat) => { player.seat = seat; });
    if (this.ownerId && !this.players.some(player => player.id === this.ownerId)) {
      this.ownerId = this.players.find(player => !player.bot)?.id || this.players[0]?.id || null;
    }
  }

  addBot(name = 'Bot') {
    if (this.players.length >= this.maxPlayers) throw new Error('Phòng đã đầy');
    const player = new Player({ id: `bot-${Date.now()}-${this.players.length}`, name, bot: true, chips: this.startingChips });
    this.addPlayer(player);
    player.ready = true;
    return player;
  }
}
