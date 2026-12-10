import { ingredients } from './game.js';

const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const knifeFrames = Array.from({ length: 4 }, (_, index) => '/img/knives/knife-action-' + index + '.png');
let chopTimer;

export function preloadCutSprites() {
  const frames = ingredients.flatMap(name => Array.from({ length: 4 }, (_, index) => ingredientFrame(name, index)));
  return Promise.allSettled([...frames, ...knifeFrames].map(path => {
    const image = new Image();
    image.src = path;
    return image.decode();
  }));
}

export function ingredientFrame(name, index) {
  return '/img/ingredients/' + name + '-' + index + '.png';
}

export function swingKnife(knife) {
  clearInterval(chopTimer);
  let frame = 0;
  knife.src = motion.matches ? knifeFrames[2] : knifeFrames[frame];
  chopTimer = setInterval(() => {
    frame++;
    if (frame === 4) {
      clearInterval(chopTimer);
      knife.src = knifeFrames[0];
      return;
    }
    if (!motion.matches) knife.src = knifeFrames[frame];
  }, 30);
}

export function flyIngredient(sprite, bowl) {
  if (motion.matches || sprite.hidden) return;
  const start = sprite.getBoundingClientRect();
  const end = bowl.getBoundingClientRect();
  const x = end.left + (end.width - start.width) / 2 - start.left;
  const y = end.top + (end.height - start.height) / 2 - start.top;
  const flight = sprite.cloneNode();
  flight.removeAttribute('id');
  flight.className = 'ingredient-flight';
  Object.assign(flight.style, { left: start.left + 'px', top: start.top + 'px', width: start.width + 'px', height: start.height + 'px' });
  document.body.append(flight);
  const animation = flight.animate([
    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    { transform: 'translate(' + x + 'px, ' + y + 'px) scale(.58)', opacity: .25 }
  ], { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  animation.onfinish = animation.oncancel = () => flight.remove();
}

export function showReward(coin, animate) {
  if (!animate || motion.matches) return;
  coin.getAnimations().forEach(animation => animation.cancel());
  coin.animate([
    { transform: 'translateY(24%) scale(.95)', opacity: .65 },
    { transform: 'translateY(-30%) scale(1)', opacity: 1 }
  ], { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
}
