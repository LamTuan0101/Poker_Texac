export function cardUrl(code) {
  return code === 'back' ? '/assets/cards/back.svg' : `/assets/cards/${code}.svg`;
}

export function renderCommunity(container, codes) {
  container.innerHTML = '';
  for (let i = 0; i < 5; i++) {
    const image = document.createElement('img');
    image.className = 'poker-card';
    image.src = i < codes.length ? cardUrl(codes[i]) : '/assets/cards/back.svg';
    if (i >= codes.length) image.style.visibility = 'hidden';
    container.append(image);
  }
}

export function renderSeats(container, state, selfId) {
  container.innerHTML = '';ss
  const positions = [
    [50, 6], [82, 20], [88, 68], [50, 94], [12, 68], [18, 20]
  ];
  state.players.forEach((player, index) => {
    const pos = positions[index] || [50, 50];
    const seat = document.createElement('div');
    seat.className = `seat${state.turnPlayerId === player.id ? ' active pulse-turn' : ''}${player.folded ? ' folded' : ''}`;
    if (state.winners?.includes(player.id)) seat.classList.add('winner-glow');
    seat.style.left = `${pos[0]}%`;
    seat.style.top = `${pos[1]}%`;
    seat.dataset.playerId = player.id;
    seat.innerHTML = `<div class="seat-avatar">${['♠','♣','♦','♥'][player.avatar % 4]}</div>
      <div class="seat-info"><b>${escapeHtml(player.name)}${player.id === state.ownerId ? ' 👑' : ''}</b>
      <em>◉ ${player.chips.toLocaleString('vi-VN')}</em><small>${escapeHtml(player.lastAction || '')}</small></div>`;
    const cards = document.createElement('div');
    cards.className = 'seat-cards';
    (player.holeCards.length ? player.holeCards : ['back', 'back']).forEach(code => {
      if (!player.holeCards.length && !state.started) return;
      const img = document.createElement('img');
      img.className = 'poker-card seat-card';
      img.src = cardUrl(code);
      cards.append(img);
    });
    seat.append(cards);
    container.append(seat);
  });
}

function escapeHtml(text) {
  const el = document.createElement('span');
  el.textContent = text;
  return el.innerHTML;
}
