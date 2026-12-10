import { ingredients } from './game.js';

const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const knifeFrames = Array.from({ length: 4 }, (_, index) => '/img/knives/knife-action-' + index + '.png');
let chopTimer;
let boardImpact;
const crumbColors = { onion: '#a45593', yuca: '#f6da88', fish: '#ca5f56' };
const scatter = [[-16, -13], [11, -17], [19, -5], [-9, -21]];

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

export function cutImpact(stage, ingredient) {
  if (motion.matches) return;
  boardImpact?.cancel();
  boardImpact = stage.animate([
    { transform: 'translateY(0)' }, { transform: 'translateY(2px)', offset: .28 }, { transform: 'translateY(0)' }
  ], { duration: 110, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  stage.querySelector('.cut-crumbs')?.remove();
  const crumbs = document.createElement('span');
  crumbs.className = 'cut-crumbs';
  crumbs.setAttribute('aria-hidden', 'true');
  stage.append(crumbs);
  for (const [x, y] of scatter) {
    const crumb = document.createElement('i');
    crumb.style.backgroundColor = crumbColors[ingredient];
    crumbs.append(crumb);
    const flight = crumb.animate([
      { transform: 'translate(0, 0)', opacity: 1 },
      { transform: `translate(${x}px, ${y}px)`, opacity: 0 }
    ], { duration: 145, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    flight.onfinish = () => crumbs.remove();
  }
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
