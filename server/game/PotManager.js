export default class PotManager {
  constructor() {
    this.pots = [];
  }

  reset() { this.pots = []; }

  add(playerId, amount) {
    let pot = this.pots.find(p => p.eligible.has(playerId));
    if (!pot) {
      pot = { amount: 0, eligible: new Set([playerId]) };
      this.pots.push(pot);
    }
    pot.amount += amount;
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
        eligible: new Set(contributors.filter(p => !p.folded).map(p => p.id))
      });
      previous = level;
    }
    if (!this.pots.length) this.pots.push({ amount: 0, eligible: new Set(players.filter(p => !p.folded).map(p => p.id)) });
    return this.total;
  }

  get total() { return this.pots.reduce((sum, pot) => sum + pot.amount, 0); }
}
