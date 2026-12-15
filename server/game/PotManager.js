export default class PotManager {
  constructor() {
    this.pots = [];
  }

  reset() { this.pots = []; }

  refundUncalled(players) {
    let refunded = 0;
    while (true) {
      const ranked = [...players]
        .filter(player => player.contributed > 0)
        .sort((a, b) => b.contributed - a.contributed);
      if (ranked.length === 0 || ranked[0].contributed === (ranked[1]?.contributed ?? 0)) break;
      const top = ranked[0];
      const excess = top.contributed - (ranked[1]?.contributed ?? 0);
      top.contributed -= excess;
      top.bet = Math.max(0, top.bet - excess);
      top.chips += excess;
      refunded += excess;
    }
    return refunded;
  }

  calculateContributions(players) {
    this.pots = [];
    const levels = [...new Set(players.map(p => p.contributed || 0).filter(v => v > 0))].sort((a, b) => a - b);
    let previous = 0;
    for (const level of levels) {
      const contributors = players.filter(p => (p.contributed || 0) >= level);
      const amount = (level - previous) * contributors.length;
      this.pots.push({
        amount,
        eligible: new Set(contributors.filter(p => !p.folded).map(p => p.id)),
        contributors: contributors.map(p => p.id)
      });
      previous = level;
    }
    return this.total;
  }

  get total() { return this.pots.reduce((sum, pot) => sum + pot.amount, 0); }
}
