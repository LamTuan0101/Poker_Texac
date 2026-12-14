import { RANKS, SUITS } from '../utils/constants.js';

export default class Deck {
  constructor(random = Math.random) {
    this.cards = SUITS.flatMap(suit => RANKS.map(rank => ({ rank, suit, code: `${rank}${suit}` })));
    this.random = random;
  }

  shuffle() {
    for (let i = this.cards.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]];
    }
    return this;
  }

  draw() {
    const card = this.cards.pop();
    if (!card) throw new Error('Hết bài');
    return card;
  }
}
