// Piloti e kart tra cui scegliere. Ognuno sposta qualche punto da una statistica all'altra:
// la somma dei suoi `mods` deve fare sempre 0 (lo controllano i test). I modelli 3D hanno lo stesso `id`.

export const DRIVERS = [
  { id: 'pilota', name: 'Pilota', blurb: 'Il classico: né pregi né difetti', mods: {} },
  { id: 'robot', name: 'Bullone', blurb: 'Robot di latta, tutto ferro', mods: { weight: 2, speed: -1, accel: -1 } },
  { id: 'nonna', name: 'Nonna Turbo', blurb: 'Il brodo è sul fuoco, ha fretta', mods: { speed: 2, accel: -1, drift: -1 } },
  { id: 'rana', name: 'Cra Cra', blurb: 'Scatta come una molla', mods: { accel: 2, weight: -1, speed: -1 } },
  { id: 'polpo', name: 'Tentacolo', blurb: 'Otto braccia, un solo volante', mods: { drift: 2, weight: -1, accel: -1 } },
  { id: 'fantasma', name: 'Bu', blurb: 'Non pesa niente, passa inosservato', mods: { weight: -3, speed: 1, accel: 1, drift: 1 } },
];

export const KARTS = [
  { id: 'basico', name: 'Basico', blurb: 'Fa tutto, senza sorprese', mods: {} },
  { id: 'nuvola', name: 'Nuvoletta', blurb: 'Soffice, leggera, parte subito', mods: { weight: -4, accel: 4 } },
  { id: 'razzo', name: 'Razzo', blurb: 'Va fortissimo, quando si è lanciato', mods: { speed: 3, accel: -2, weight: -1 } },
  { id: 'vasca', name: 'Vasca', blurb: 'Ghisa smaltata: si spostano gli altri', mods: { weight: 3, drift: 1, speed: -2, accel: -2 } },
  { id: 'ciabatta', name: 'Ciabatta', blurb: 'Scivola in curva che è un piacere', mods: { drift: 3, weight: -2, speed: -1 } },
  { id: 'moka', name: 'Moka', blurb: 'Pressione alta, dritta come un treno', mods: { accel: 2, weight: 1, drift: -3 } },
];

const find = (list, id) => list.find((x) => x.id === id) ?? list[0];
export const driverById = (id) => find(DRIVERS, id);
export const kartById = (id) => find(KARTS, id);
