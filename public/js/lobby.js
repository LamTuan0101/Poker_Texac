export class Lobby {
  constructor(socket) {
    this.socket = socket;
    this.avatar = 0;
  }

  setup() {
    const savedName = localStorage.getItem('royalFeltName');
    const savedAvatar = Number(localStorage.getItem('royalFeltAvatar') || 0);
    if (savedName) document.querySelector('#playerName').value = savedName;
    this.avatar = savedAvatar;
    const picker = document.querySelector('#avatarPicker');
    picker.innerHTML = '';
    ['♠', '♣', '♦', '♥'].forEach((symbol, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `avatar-option${index === savedAvatar ? ' selected' : ''}`;
      button.textContent = symbol;
      button.onclick = () => {
        this.avatar = index;
        localStorage.setItem('royalFeltAvatar', String(index));
        picker.querySelectorAll('button').forEach((b, i) => b.classList.toggle('selected', i === index));
      };
      picker.append(button);
    });
  }

  payload(extra = {}) {
    const name = document.querySelector('#playerName').value.trim() || 'Người chơi';
    localStorage.setItem('royalFeltName', name);
    localStorage.setItem('royalFeltAvatar', String(this.avatar));
    return { name, avatar: this.avatar, ...extra };
  }
}
