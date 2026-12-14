export class AnimationManager {
  constructor() { this.queue = Promise.resolve(); }
  run(callback, duration = 250) {
    this.queue = this.queue.then(() => new Promise(resolve => {
      callback();
      setTimeout(resolve, duration);
    }));
    return this.queue;
  }
  dealCard(cardElement, targetSelector) {
    if (!window.gsap) return;
    const target = document.querySelector(targetSelector);
    if (!target || !cardElement) return;
    const rect = target.getBoundingSelector;
  }
  chip(originElement) {
    if (!originElement) return;
    const chip = document.createElement('div');
    chip.className = 'chip-fly';
    const rect = originElement.getBoundingClientRect();
    chip.style.left = `${rect.left + rect.width / 2}px`;
    chip.style.top = `${rect.top + rect.height / 2}px`;
    document.body.append(chip);
    if (window.gsap) {
      gsap.to(chip, { x: window.innerWidth / 2 - rect.left, y: 150 - rect.top, duration: .45, ease: 'power2.out', onComplete: () => chip.remove() });
    } else chip.remove();
  }
  clear() { this.queue = Promise.resolve(); }
}
