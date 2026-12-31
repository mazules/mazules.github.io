export const FACTIONS = {
  pueblo: { name: 'Pueblo', color: '#2ecc71', rgb: [0.18, 0.8, 0.44], spawn: [-78, 0, -8] },
  orden:  { name: 'Orden',  color: '#3498db', rgb: [0.2, 0.6, 0.86],  spawn: [78, 0, 8] }
};

export const WEAPONS = {
  fists:  { id: 'fists',  name: 'Puños',    dmg: 14, range: 3.2, speed: 0,  cd: 0.45, color: '#fff',    melee: true },
  knife:  { id: 'knife',  name: 'Cuchillo', dmg: 28, range: 3.8, speed: 0,  cd: 0.55, color: '#ddd',    melee: true },
  pistol: { id: 'pistol', name: 'Pistola',  dmg: 22, range: 46,  speed: 44, cd: 0.32, color: '#f1c40f', radius: 0.55 },
  tank:   { id: 'tank',   name: 'Tanque',   dmg: 65, range: 64,  speed: 30, cd: 1.35, color: '#ff6b35', radius: 1.15 }
};

export const ITEMS = {
  bucket_empty: { id: 'bucket_empty', name: 'Balde vacío',   price: 40 },
  bucket_milk:  { id: 'bucket_milk',  name: 'Balde de leche', price: 95 },
  bucket_water: { id: 'bucket_water', name: 'Balde con agua', price: 50 },
  rope:         { id: 'rope',         name: 'Cuerda',        price: 35 },
  flashlight:   { id: 'flashlight',   name: 'Linterna',      price: 60 },
  tools:        { id: 'tools',        name: 'Herramientas',  price: 120 },
  meat:         { id: 'meat',         name: 'Carne fresca',  price: 85 }
};

export const ARCHETYPES = {
  soldier: { hp: 160, speed: 5.5, range: 24, reward: 110, regen: 4 },
  police:  { hp: 120, speed: 6.2, range: 22, reward: 75,  regen: 2 },
  cow:     { hp: 60,  speed: 1.8, reward: 55 },
  bull:    { hp: 110, speed: 2.6, reward: 90 },
  dog:     { hp: 70,  speed: 6.8, reward: 0  },
  taxi:    { hp: 220, speed: 12.5, reward: 65 }
};

export const KEY_ZONES = [
  { id: 'bridge',    name: 'Puente & Bandera',  x: 0,   z: 0,   r: 14, color: '#f1c40f', type: 'war' },
  { id: 'raft',      name: 'Balsa Contrabando', x: 0,   z: -42, r: 9,  color: '#9b59b6', type: 'black' },
  { id: 'shop_p',    name: 'Ferretería Pueblo', x: -34, z: -26, r: 8,  color: '#e67e22', type: 'shop' },
  { id: 'shop_o',    name: 'Ferretería Orden',  x: 34,  z: 26,  r: 8,  color: '#e67e22', type: 'shop' },
  { id: 'farm',      name: 'Granja & Ganado',   x: -54, z: 42,  r: 18, color: '#27ae60', type: 'farm' },
  { id: 'police_p',  name: 'Policía Pueblo',    x: -44, z: 12,  r: 8,  color: '#5dade2', type: 'police' },
  { id: 'police_o',  name: 'Policía Orden',     x: 44,  z: -12, r: 8,  color: '#5dade2', type: 'police' },
  { id: 'gov_p',     name: 'Gobernación P.',    x: -66, z: -18, r: 9,  color: '#f5b041', type: 'gov' },
  { id: 'gov_o',     name: 'Gobernación O.',    x: 66,  z: 18,  r: 9,  color: '#f5b041', type: 'gov' },
  { id: 'hosp_p',    name: 'Hospital Pueblo',   x: -52, z: -38, r: 8,  color: '#ec7063', type: 'hospital' },
  { id: 'hosp_o',    name: 'Hospital Orden',    x: 52,  z: 38,  r: 8,  color: '#ec7063', type: 'hospital' },
  { id: 'garage_p',  name: 'Taller Pueblo',     x: -34, z: 26,  r: 8,  color: '#95a5a6', type: 'garage' },
  { id: 'gym_o',     name: 'Gimnasio Orden',    x: 34,  z: -26, r: 8,  color: '#af7ac5', type: 'gym' },
  { id: 'hide_p',    name: 'Escondite Pueblo',  x: -24, z: -48, r: 7,  color: '#5d6d7e', type: 'hide' },
  { id: 'hide_o',    name: 'Escondite Orden',   x: 24,  z: 48,  r: 7,  color: '#5d6d7e', type: 'hide' }
];

export const DAILY_MISSIONS = [
  { id: 'm_milk',  title: 'Ordeña 1 vaca (requiere balde vacío)', target: 1, reward: 150, itemReq: 'bucket_empty' },
  { id: 'm_fire',  title: 'Apaga 1 incendio o mejora una casa',   target: 1, reward: 180 },
  { id: 'm_war',   title: 'Mantente en el puente (10s)',          target: 10, reward: 220 },
  { id: 'm_taxi',  title: 'Completa 1 carrera de taxi',           target: 1, reward: 200 }
];

/**
 * Genera 128 lotes/casas ordenadas en manzanas (64 Pueblo, 64 Orden).
 * Mezcla determinista de: 'built' (niveles 1-3), 'building' (con progreso), 'empty'.
 */
export function generateCityLots() {
  const lots = [];
  let idx = 0;
  for (const side of ['pueblo', 'orden']) {
    const dir = side === 'pueblo' ? -1 : 1;
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const x = dir * (24 + col * 9.5);
        const z = -42 + row * 12;
        const r = (row * 7 + col * 13 + idx) % 10;
        const state = r < 5 ? 'built' : (r < 7 ? 'building' : 'empty');
        lots.push({
          id: `lot_${idx}`,
          faction: side,
          x, z,
          state,
          level: state === 'built' ? (1 + (idx % 3)) : 0,
          progress: state === 'building' ? (25 + (idx % 50)) : (state === 'built' ? 100 : 0),
          owner: state === 'built' && idx % 4 === 0 ? 'Bot' : null,
          burning: idx === 12 || idx === 91
        });
        idx++;
      }
    }
  }
  return lots;
}
