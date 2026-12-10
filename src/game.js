export const ingredients = ['onion', 'yuca', 'fish'];
const baseTime = 15_000;
const bonusPerDelivery = 100;
const maxBonus = 30_000;
const maxRunAge = 95_000;

export class Round {
  constructor(settings, saved, now = Date.now()) {
    this.id = settings.run_id;
    const hasLocalStart = Number.isFinite(saved?.started);
    this.started = hasLocalStart ? saved.started : now;
    this.targets = settings.knife_sharp ? [3, 3, 4] : [5, 5, 6];
    this.strength = settings.knife_big ? 2 : 1;
    this.automatic = settings.auto_cut;
    this.coinsPerPlate = (10 + 3 * ((settings.plate_level ?? 1) - 1))
      * [1, 1.25, 1.5, 2][(settings.fish_tier ?? 1) - 1] + (settings.chifle ? 5 : 0);
    this.plates = saved?.plates ?? 0;
    this.cuts = saved?.cuts ?? [0, 0, 0];
    this.broth = saved?.broth ?? false;
    this.lastTick = hasLocalStart && Number.isFinite(saved?.lastTick) ? saved.lastTick : now;
  }

  get ready() {
    return this.cuts.every((cut, index) => cut >= this.targets[index]);
  }

  get deadline() {
    return this.started + baseTime + this.bonus;
  }

  get bonus() {
    return Math.min(maxBonus, this.plates * bonusPerDelivery);
  }

  remaining(now = Date.now()) {
    return Math.max(0, this.deadline - now);
  }

  estimatedCoins(plates = this.plates) {
    return Math.round(plates * this.coinsPerPlate);
  }

  expired(now = Date.now()) {
    return now > this.started + maxRunAge;
  }

  tick(now = Date.now()) {
    const until = Math.min(now, this.deadline);
    const elapsed = Math.max(0, until - this.lastTick);
    if (this.automatic && elapsed && !this.ready) {
      this.cuts = this.cuts.map((cut, index) => Math.min(this.targets[index], cut + elapsed / 250));
    }
    this.lastTick = Math.max(this.lastTick, until);
  }

  act(action, now = Date.now()) {
    this.tick(now);
    if (!this.remaining(now)) return false;
    if (action === 'broth' && this.ready && !this.broth) {
      this.broth = true;
      return true;
    }
    if (action === 'serve' && this.broth) {
      this.plates++;
      this.cuts = [0, 0, 0];
      this.broth = false;
      return true;
    }
    const index = ingredients.indexOf(action);
    if (index === -1 || this.cuts[index] >= this.targets[index]) return false;
    this.cuts[index] = Math.min(this.targets[index], this.cuts[index] + this.strength);
    return true;
  }

  snapshot() {
    const { id, started, plates, cuts, broth, lastTick } = this;
    return { id, started, plates, cuts, broth, lastTick };
  }
}
