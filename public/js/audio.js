export class AudioManager {
  constructor() {
    this.enabled = localStorage.getItem('royalFeltSound') !== 'off';
    this.volume = Number(localStorage.getItem('royalFeltVolume') || 0.35);
    this.context = null;
  }
  ensure() {
    if (!this.context) this.context = new (window.AudioContext || window.webkitAudioContext)();
  }
  tone(frequency = 440, duration = 0.08, type = 'sine') {
    if (!this.enabled) return;
    this.ensure();
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.value = this.volume;
    gain.gain.exponentialRampToValueAtTime(0.001, this.context.currentTime + duration);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start();
    oscillator.stop(this.context.currentTime + duration);
  }
  play(action) {
    const tones = { deal: 520, chip: 680, check: 410, call: 460, raise: 760, allin: 880, fold: 220, win: 980, turn: 620 };
    this.tone(tones[action] || 440, action === 'win' ? .25 : .07, action === 'win' ? 'triangle' : 'sine');
  }
  toggle() {
    this.enabled = !this.enabled;
    localStorage.setItem('royalFeltSound', this.enabled ? 'on' : 'off');
  }
}
