import { cardUrl } from './renderer.js';

export class AnimationManager {
  constructor() {
    this.timelines = new Set();
    this.clones = new Set();
    this.queue = Promise.resolve();
    this.transitionQueue = Promise.resolve();
    this.generation = 0;
    this.latestStateVersion = -1;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.enabled = localStorage.getItem('royalFeltAnimations') !== 'off';
  }

  runQueued(callback) {
    this.queue = this.queue.then(() => this.enabled && !this.reducedMotion ? callback() : undefined);
    return this.queue;
  }

  timeline(build) {
    if (!this.enabled || this.reducedMotion || !window.gsap) return Promise.resolve();
    return new Promise(resolve => {
      const timeline = window.gsap.timeline({
        onComplete: () => { this.timelines.delete(timeline); resolve(); },
        onInterrupt: () => { this.timelines.delete(timeline); resolve(); }
      });
      this.timelines.add(timeline);
      build(timeline);
    });
  }

  shuffleDeck() {
    const deck = document.querySelector('#deckAnchor');
    if (!deck) return Promise.resolve();
    return this.timeline(tl => tl
      .fromTo(deck, { opacity: 0, scale: .8, rotation: -12 }, { opacity: 1, scale: 1, rotation: 0, duration: .18 })
      .to(deck, { x: -9, rotation: -8, duration: .12, repeat: 2, yoyo: true })
      .to(deck, { x: 8, rotation: 7, duration: .12, repeat: 2, yoyo: true })
      .to(deck, { x: 0, rotation: 0, duration: .12 }));
  }

  dealCards(state) {
    if (!this.enabled || this.reducedMotion || !window.gsap) return Promise.resolve();
    const deck = document.querySelector('#deckAnchor');
    if (!deck) return Promise.resolve();
    const players = [...state.players].sort((a, b) => a.seat - b.seat);
    const buttonSeat = players.findIndex(player => player.id === state.dealerId);
    const first = players.length === 2 ? Math.max(0, buttonSeat) : (buttonSeat + 1) % players.length;
    const ordered = players.map((_, offset) => players[(first + offset) % players.length]);
    const source = deck.getBoundingClientRect();
    const moves = [];
    for (let round = 0; round < 2; round++) {
      for (const player of ordered) {
        const seat = document.querySelector(`.seat[data-player-id="${CSS.escape(player.id)}"]`);
        const image = seat?.querySelectorAll('.seat-card')[round];
        if (!image) continue;
        const target = image.getBoundingClientRect();
        const clone = this.makeClone(image, source);
        clone.style.left = `${target.left}px`;
        clone.style.top = `${target.top}px`;
        moves.push({ clone, target, delay: moves.length * .12 });
      }
    }
    return this.timeline(tl => {
      moves.forEach(({ clone, target, delay }) => {
        tl.fromTo(clone, {
          x: source.left - target.left, y: source.top - target.top, rotation: -8, scale: .9, opacity: 1
        }, {
          x: 0, y: 0, rotation: 0, scale: 1, duration: .22, ease: 'power2.out',
          onComplete: () => clone.remove()
        }, delay);
      });
    });
  }

  flipCard(image, code) {
    if (!image) return Promise.resolve();
    const revealUrl = cardUrl(code);
    if (!this.enabled || this.reducedMotion || !window.gsap) {
      image.src = revealUrl;
      image.dataset.code = code;
      return Promise.resolve();
    }
    return this.timeline(tl => {
      tl.to(image, {
        rotateY: 90, duration: .12, ease: 'power1.in',
        onComplete: () => { image.src = revealUrl; image.dataset.code = code; }
      }).fromTo(image, { rotateY: -90 }, { rotateY: 0, duration: .12, ease: 'power1.out' });
    });
  }

  revealCards(codes, startIndex = 0) {
    const images = [...document.querySelectorAll('#communityCards .poker-card')];
    return this.runQueued(async () => {
      for (let index = 0; index < codes.length; index++) {
        await this.flipCard(images[startIndex + index], codes[index]);
      }
    });
  }

  revealFlop(codes) { return this.revealCards(codes.slice(0, 3), 0); }
  revealTurn(codes) { return this.revealCards(codes.slice(3, 4), 3); }
  revealRiver(codes) { return this.revealCards(codes.slice(4, 5), 4); }

  betChips(origin, target = document.querySelector('#potValue'), count = 3) {
    if (!this.enabled || this.reducedMotion || !window.gsap) return Promise.resolve();
    if (!origin || !target) return Promise.resolve();
    const sourceRect = origin.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const chips = Array.from({ length: Math.min(6, Math.max(1, count)) }, (_, index) => {
      const element = document.createElement('div');
      element.className = 'chip-fly';
      element.style.left = `${sourceRect.left + sourceRect.width / 2}px`;
      element.style.top = `${sourceRect.top + sourceRect.height / 2}px`;
      element.style.zIndex = '110';
      element.style.position = 'fixed';
      element.style.pointerEvents = 'none';
      document.body.append(element);
      this.clones.add(element);
      return element;
    });
    return this.timeline(tl => chips.forEach((chip, index) => {
      tl.to(chip, {
        x: targetRect.left + targetRect.width / 2 - sourceRect.left,
        y: targetRect.top + targetRect.height / 2 - sourceRect.top,
        rotation: 280 + index * 35,
        duration: .35,
        delay: index * .04,
        ease: 'power2.in',
        onComplete: () => { chip.remove(); this.clones.delete(chip); }
      }, index * .04);
    }));
  }

  collectChips() {
    const pot = document.querySelector('#potValue');
    const seats = [...document.querySelectorAll('.seat')];
    return Promise.all(seats.map(seat => this.betChips(seat, pot, 2)));
  }

  foldCards(playerId) {
    const cards = document.querySelector(`.seat[data-player-id="${CSS.escape(playerId)}"] .seat-cards`);
    if (!cards) return Promise.resolve();
    return this.timeline(tl => tl.to(cards, {
      x: 18, y: -16, rotation: -15, opacity: 0, duration: .32,
      onComplete: () => window.gsap?.set(cards, { clearProps: 'transform,opacity' })
    }));
  }

  allInAnimation(playerId) {
    const seat = document.querySelector(`.seat[data-player-id="${CSS.escape(playerId)}"]`);
    if (!seat) return Promise.resolve();
    return this.timeline(tl => tl.fromTo(seat, { scale: 1 }, { scale: 1.08, duration: .2, yoyo: true, repeat: 3 }));
  }

  showdownAnimation(state) {
    return this.runQueued(async () => {
      for (const player of state.players.filter(candidate => !candidate.folded && candidate.holeCards.length === 2)) {
        const seat = document.querySelector(`.seat[data-player-id="${CSS.escape(player.id)}"]`);
        const images = [...(seat?.querySelectorAll('.seat-card') || [])];
        if (player.id !== state.viewerId) {
          images.forEach(image => {
            image.src = cardUrl('back');
            image.dataset.code = 'back';
          });
        }
        for (let index = 0; index < images.length; index++) {
          if (player.id !== state.viewerId && player.holeCards[index] !== 'back') {
            await this.flipCard(images[index], player.holeCards[index]);
          }
        }
      }
    });
  }

  highlightWinningCards(state) {
    const winners = state.players.filter(player => state.winners?.includes(player.id));
    for (const player of winners) {
      const winning = new Set(player.handResult?.cards || []);
      document.querySelectorAll(`.seat[data-player-id="${CSS.escape(player.id)}"] .seat-card`).forEach(image => {
        image.classList.toggle('winning-card', winning.has(image.dataset.code));
        image.classList.toggle('dimmed-card', winning.size > 0 && !winning.has(image.dataset.code));
      });
    }
  }

  distributePot(state) {
    const pot = document.querySelector('.pot-badge');
    if (!pot) return Promise.resolve();
    const moves = [];
    for (const potResult of state.pots || []) {
      for (const winnerId of potResult.winners) {
        const seat = document.querySelector(`.seat[data-player-id="${CSS.escape(winnerId)}"]`);
        const payout = potResult.payouts[winnerId] || 0;
        if (seat && payout > 0) moves.push(this.betChips(pot, seat, Math.min(6, Math.ceil(payout / 100))));
      }
    }
    return Promise.all(moves);
  }

  winnerAnimation(state) {
    for (const playerId of state.winners || []) {
      const seat = document.querySelector(`.seat[data-player-id="${CSS.escape(playerId)}"]`);
      seat?.classList.add('winner-glow');
    }
    return this.timeline(tl => {
      const winners = document.querySelectorAll('.seat.winner-glow');
      if (winners.length) tl.fromTo(winners, { scale: 1 }, { scale: 1.05, duration: .3, yoyo: true, repeat: 3 });
    });
  }

  resetTable() {
    document.querySelectorAll('.winning-card, .dimmed-card').forEach(image => {
      image.classList.remove('winning-card', 'dimmed-card');
    });
    document.querySelectorAll('.seat.winner-glow').forEach(seat => seat.classList.remove('winner-glow'));
    document.querySelectorAll('.seat-cards, .poker-card').forEach(element => window.gsap?.set(element, { clearProps: 'transform,opacity' }));
    document.querySelectorAll('#deckAnchor').forEach(deck => window.gsap?.set(deck, { clearProps: 'all' }));
  }

  async transition(previous, next) {
    if (previous && next && (previous.gameId !== next.gameId || previous.handId !== next.handId)) {
      this.cancelAll();
    }
    this.latestStateVersion = Math.max(this.latestStateVersion, next?.stateVersion ?? -1);
    const generation = this.generation;
    this.transitionQueue = this.transitionQueue.then(() => this.performTransition(previous, next, generation));
    return this.transitionQueue;
  }

  async performTransition(previous, next, generation) {
    if (generation !== this.generation || next?.stateVersion !== this.latestStateVersion) return;
    if (!previous || !next || previous.gameId !== next.gameId || previous.handId !== next.handId) {
      if (previous && next && ((!previous.started && next.started) || (previous.gameId === next.gameId && next.handId > previous.handId))) {
        this.resetTable();
        await this.shuffleDeck();
        if (generation !== this.generation || next.stateVersion !== this.latestStateVersion) return;
        await this.dealCards(next);
      }
      return;
    }
    const previousById = new Map(previous.players.map(player => [player.id, player]));
    for (const player of next.players) {
      const oldPlayer = previousById.get(player.id);
      if (!oldPlayer) continue;
      if (!oldPlayer.folded && player.folded) await this.foldCards(player.id);
      if (oldPlayer.lastAction !== 'All-in' && player.lastAction === 'All-in') await this.allInAnimation(player.id);
      if (oldPlayer.lastAction !== player.lastAction
          && ['SB', 'BB', 'Theo', 'Tố', 'All-in'].includes(player.lastAction)) {
        const seat = document.querySelector(`.seat[data-player-id="${CSS.escape(player.id)}"]`);
        await this.betChips(seat);
        if (generation !== this.generation || next.stateVersion !== this.latestStateVersion) return;
      }
    }
    if (next.board.length > previous.board.length) {
      await this.collectChips();
      if (generation !== this.generation || next.stateVersion !== this.latestStateVersion) return;
      if (previous.board.length < 3 && next.board.length >= 3) await this.revealFlop(next.board);
      if (previous.board.length < 4 && next.board.length >= 4) await this.revealTurn(next.board);
      if (previous.board.length < 5 && next.board.length >= 5) await this.revealRiver(next.board);
    }
    if (next.stage === 'showdown' && previous.stage !== 'showdown') {
      if (generation !== this.generation || next.stateVersion !== this.latestStateVersion) return;
      await this.showdownAnimation(next);
      this.highlightWinningCards(next);
      await this.distributePot(next);
      await this.winnerAnimation(next);
    }
  }

  makeClone(element, origin) {
    const clone = element.cloneNode(true);
    clone.classList.add('animation-clone');
    clone.style.position = 'fixed';
    clone.style.left = `${origin.left}px`;
    clone.style.top = `${origin.top}px`;
    clone.style.width = `${element.getBoundingClientRect().width}px`;
    clone.style.height = `${element.getBoundingClientRect().height}px`;
    clone.style.margin = '0';
    clone.style.zIndex = '120';
    clone.style.pointerEvents = 'none';
    document.body.append(clone);
    this.clones.add(clone);
    return clone;
  }

  cancelAll() {
    this.generation++;
    for (const timeline of this.timelines) timeline.kill();
    this.timelines.clear();
    for (const clone of this.clones) clone.remove();
    this.clones.clear();
    document.querySelectorAll('.seat-cards, .poker-card, .seat').forEach(element => {
      window.gsap?.set(element, { clearProps: 'transform,opacity' });
    });
    this.queue = Promise.resolve();
  }
}
