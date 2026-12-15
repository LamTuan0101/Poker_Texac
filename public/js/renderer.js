export function cardUrl(code) {
  return code === 'back' ? '/assets/cards/back.svg' : `/assets/cards/${code}.svg`;
}

export function renderCommunity(container, codes) {
  for (let i = 0; i < 5; i++) {
    let image = container.children[i];
    if (!image) {
      image = document.createElement('img');
      image.className = 'poker-card';
      image.alt = 'Lá bài chung';
      image.dataset.code = '';
      container.append(image);
    }
    image.style.visibility = i < codes.length ? 'visible' : 'hidden';
    const code = codes[i];
    if (code && image.dataset.code !== code) {
      image.src = cardUrl(code);
      image.dataset.code = code;
    } else if (!code && image.dataset.code) {
      image.src = '/assets/cards/back.svg';
      image.dataset.code = '';
    }
  }
}

export function renderSeats(container, state, selfId) {
  const positions = [
    [50, 6], [82, 20], [88, 68], [50, 94], [12, 68], [18, 20]
  ];
  const liveIds = new Set(state.players.map(player => player.id));
  container.querySelectorAll('.seat').forEach(seat => {
    if (!liveIds.has(seat.dataset.playerId)) seat.remove();
  });
  state.players.forEach(player => {
    let seat = [...container.children].find(element => element.dataset.playerId === player.id);
    if (!seat) {
      seat = document.createElement('div');
      seat.className = 'seat';
      seat.dataset.playerId = player.id;
      const avatar = document.createElement('div');
      avatar.className = 'seat-avatar';
      const avatarSymbol = document.createElement('span');
      avatarSymbol.className = 'avatar-symbol';
      const timerRing = document.createElement('span');
      timerRing.className = 'turn-timer';
      avatar.append(avatarSymbol, timerRing);
      const info = document.createElement('div');
      info.className = 'seat-info';
      const name = document.createElement('b');
      const chips = document.createElement('em');
      const roles = document.createElement('small');
      roles.className = 'seat-roles';
      const action = document.createElement('small');
      info.append(name, chips, roles, action);
      const cards = document.createElement('div');
      cards.className = 'seat-cards';
      seat.append(avatar, info, cards);
      container.append(seat);
    }
    const index = Number.isInteger(player.seat) ? player.seat : state.players.indexOf(player);
    const pos = positions[index] || [50, 50];
    seat.style.left = `${pos[0]}%`;
    seat.style.top = `${pos[1]}%`;
    seat.classList.toggle('active', state.turnPlayerId === player.id);
    seat.classList.toggle('pulse-turn', state.turnPlayerId === player.id);
    seat.classList.toggle('folded', player.folded);
    seat.classList.toggle('winner-glow', state.winners?.includes(player.id));
    seat.querySelector('.avatar-symbol').textContent = ['♠', '♣', '♦', '♥'][player.avatar % 4];
    const roles = [
      player.id === state.dealerId ? 'D' : '',
      player.id === state.smallBlindId ? 'SB' : '',
      player.id === state.bigBlindId ? 'BB' : ''
    ].filter(Boolean);
    seat.querySelector('.seat-roles').textContent = roles.join(' · ');
    seat.querySelector('.seat-info b').textContent = `${player.name}${player.id === state.ownerId ? ' 👑' : ''}`;
    seat.querySelector('.seat-info em').textContent = `◉ ${player.chips.toLocaleString('vi-VN')}`;
    seat.querySelector('.seat-info small').textContent = player.lastAction || '';

    const cards = seat.querySelector('.seat-cards');
    const codes = player.holeCards.length ? player.holeCards : (state.started ? ['back', 'back'] : []);
    while (cards.children.length > codes.length) cards.lastElementChild.remove();
    codes.forEach((code, cardIndex) => {
      let image = cards.children[cardIndex];
      if (!image) {
        image = document.createElement('img');
        image.className = 'poker-card seat-card';
        image.alt = 'Lá bài riêng';
        image.dataset.code = '';
        cards.append(image);
      }
      if (image.dataset.code !== code) {
        image.src = cardUrl(code);
        image.dataset.code = code;
      }
    });
  });
}
