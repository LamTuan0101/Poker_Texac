import { RANKS } from '../utils/constants.js';

const rankValue = rank => RANKS.indexOf(rank) + 2;
const scored = (category, tiebreak, name, cards) => ({
  category,
  tiebreak,
  name,
  cards: cards.map(card => card.code)
});

function combinations(cards, count = 5) {
  if (count === 0) return [[]];
  const result = [];
  for (let i = 0; i <= cards.length - count; i++) {
    combinations(cards.slice(i + 1), count - 1).forEach(rest => result.push([cards[i], ...rest]));
  }
  return result;
}

export function evaluateFive(cards) {
  const values = cards.map(c => rankValue(c.rank)).sort((a, b) => b - a);
  const counts = new Map();
  values.forEach(v => counts.set(v, (counts.get(v) || 0) + 1));
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const flush = cards.every(c => c.suit === cards[0].suit);
  const unique = [...new Set(values)].sort((a, b) => b - a);
  let straight = 0;
  const wheel = JSON.stringify(unique) === JSON.stringify([14, 5, 4, 3, 2]);
  if (wheel) straight = 5;
  else if (unique.length >= 5) {
    for (let i = 0; i <= unique.length - 5; i++) {
      if (unique[i] - unique[i + 4] === 4) { straight = unique[i]; break; }
    }
  }
  if (flush && straight === 14) return scored(9, [14], 'Sảnh chúa', cards);
  if (flush && straight) return scored(8, [straight], 'Thùng phá sảnh', cards);
  if (groups[0][1] === 4) {
    const quad = groups[0][0];
    const kicker = values.find(v => v !== quad);
    return scored(7, [quad, kicker], 'Tứ quý', cards);
  }
  if (groups[0][1] === 3 && groups[1]?.[1] >= 2) {
    return scored(6, [groups[0][0], groups[1][0]], 'Cù lũ', cards);
  }
  if (flush) return scored(5, values, 'Thùng', cards);
  if (straight) return scored(4, [straight], 'Sảnh', cards);
  if (groups[0][1] === 3) {
    const kickers = values.filter(v => v !== groups[0][0]).slice(0, 2);
    return scored(3, [groups[0][0], ...kickers], 'Sám cô', cards);
  }
  if (groups[0][1] === 2 && groups[1]?.[1] === 2) {
    const pairs = [groups[0][0], groups[1][0]].sort((a, b) => b - a);
    const kicker = values.find(v => v !== pairs[0] && v !== pairs[1]);
    return scored(2, [...pairs, kicker], 'Hai đôi', cards);
  }
  if (groups[0][1] === 2) {
    const pair = groups[0][0];
    const kickers = values.filter(v => v !== pair).slice(0, 3);
    return scored(1, [pair, ...kickers], 'Một đôi', cards);
  }
  return scored(0, values, 'Mậu thầu', cards);
}

export function evaluate(cards) {
  if (cards.length < 5) return evaluateFive(cards);
  let best = null;
  for (const five of combinations(cards, 5)) {
    const result = evaluateFive(five);
    if (!best || compareEvaluations(result, best) > 0) best = { ...result, cards: five.map(card => card.code) };
  }
  return best;
}

export function compareEvaluations(a, b) {
  if (a.category !== b.category) return a.category - b.category;
  for (let i = 0; i < Math.max(a.tiebreak.length, b.tiebreak.length); i++) {
    const av = a.tiebreak[i] || 0;
    const bv = b.tiebreak[i] || 0;
    if (av !== bv) return av - bv;
  }
  return 0;
}
