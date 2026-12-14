import { RANKS } from '../utils/constants.js';

const rankValue = rank => RANKS.indexOf(rank) + 2;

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
  if (flush && straight === 14) return { category: 9, tiebreak: [14], name: 'Sảnh chúa' };
  if (flush && straight) return { category: 8, tiebreak: [straight], name: 'Thùng phá sảnh' };
  if (groups[0][1] === 4) {
    const quad = groups[0][0];
    const kicker = values.find(v => v !== quad);
    return { category: 7, tiebreak: [quad, kicker], name: 'Tứ quý' };
  }
  if (groups[0][1] === 3 && groups[1]?.[1] >= 2) {
    return { category: 6, tiebreak: [groups[0][0], groups[1][0]], name: 'Cù lũ' };
  }
  if (flush) return { category: 5, tiebreak: values, name: 'Thùng' };
  if (straight) return { category: 4, tiebreak: [straight], name: 'Sảnh' };
  if (groups[0][1] === 3) {
    const kickers = values.filter(v => v !== groups[0][0]).slice(0, 2);
    return { category: 3, tiebreak: [groups[0][0], ...kickers], name: 'Sám cô' };
  }
  if (groups[0][1] === 2 && groups[1]?.[1] === 2) {
    const pairs = [groups[0][0], groups[1][0]].sort((a, b) => b - a);
    const kicker = values.find(v => v !== pairs[0] && v !== pairs[1]);
    return { category: 2, tiebreak: [...pairs, kicker], name: 'Hai đôi' };
  }
  if (groups[0][1] === 2) {
    const pair = groups[0][0];
    const kickers = values.filter(v => v !== pair).slice(0, 3);
    return { category: 1, tiebreak: [pair, ...kickers], name: 'Một đôi' };
  }
  return { category: 0, tiebreak: values, name: 'Mậu thầu' };
}

export function evaluate(cards) {
  if (cards.length < 5) return evaluateFive(cards);
  let best = null;
  for (const five of combinations(cards, 5)) {
    const result = evaluateFive(five);
    if (!best || compareEvaluations(result, best) > 0) best = result;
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
