import { buyItem, openFishBox } from './api.js';

export const fishNames = ['Albacora común', 'Albacora fresca', 'Albacora premium', 'Recién bajada en Tarqui'];

export const catalogs = {
  upgrades: [
    { id: 'knife_sharp', sprite: 'knife-sharp', name: 'Cuchillo afilado', description: 'Reduce los puntos que requiere cada ingrediente.', price: 120, owned: p => p.knife_sharp },
    { id: 'knife_big', sprite: 'knife-big', name: 'Cuchillo grande', description: 'Suma dos puntos por corte.', price: 250, owned: p => p.knife_big },
    { id: 'auto_cut', sprite: 'knife-basic', name: 'Corte automático', description: 'Avanza cuatro puntos por segundo. Requiere ambos cuchillos.', price: 600, owned: p => p.auto_cut, available: p => p.knife_sharp && p.knife_big }
  ],
  shop: [
    { id: 'plate_2', sprite: 'bowl-2', name: 'Plato nivel 2', description: '+3 monedas base por plato.', price: 200, owned: p => p.plate_level >= 2 },
    { id: 'plate_3', sprite: 'bowl-3', name: 'Plato nivel 3', description: '+6 monedas base por plato. Requiere el nivel 2.', price: 500, owned: p => p.plate_level >= 3, available: p => p.plate_level >= 2 },
    { id: 'fish_box', sprite: 'fish-box', name: 'Caja de pescado', description: 'Prueba una calidad mejor. Si no mejora, recuperas 50 monedas.', price: 150 },
    { id: 'chifle', sprite: 'chifle', name: 'Chifle', description: '+5 monedas por plato durante la próxima ronda.', price: 60, owned: p => p.chifle }
  ]
};

export async function purchase(id, profile) {
  if (id !== 'fish_box') return { profile: await buyItem(id), message: 'Compra realizada.' };
  const box = await openFishBox();
  return {
    profile: { ...profile, fish_tier: box.fish_tier, coins: box.coins },
    message: box.refund
      ? `Salió ${fishNames[box.rolled_tier - 1]}. Recuperaste ${box.refund} monedas.`
      : `Nueva calidad: ${fishNames[box.fish_tier - 1]}.`
  };
}
