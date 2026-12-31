import { FACTIONS, WEAPONS, ITEMS, ARCHETYPES, KEY_ZONES, DAILY_MISSIONS, generateCityLots } from './data.js';
import { NetClient } from './net.js';

const canvas = document.getElementById('renderCanvas');
const engine = new BABYLON.Engine(canvas, true, { preserveDrawingBuffer: false, stencil: false, adaptToDeviceRatio: false });
engine.setHardwareScalingLevel(Math.min(1.5, window.devicePixelRatio || 1));

const scene = new BABYLON.Scene(engine);
scene.clearColor = new BABYLON.Color4(0.08, 0.13, 0.22, 1);
scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
scene.fogDensity = 0.0042;
scene.fogColor = new BABYLON.Color3(0.09, 0.15, 0.24);

// Iluminación ligera
const hemi = new BABYLON.HemisphericLight('hemi', new BABYLON.Vector3(0, 1, 0), scene);
hemi.intensity = 0.9;
const sun = new BABYLON.DirectionalLight('sun', new BABYLON.Vector3(-0.4, -1, 0.35), scene);
sun.intensity = 0.85;
sun.position = new BABYLON.Vector3(40, 60, -30);

// Estado global del juego
const playerId = 'p_' + Math.random().toString(36).slice(2, 9);
const net = new NetClient(playerId);

const state = {
  started: false,
  name: 'Ángel',
  faction: 'pueblo',
  hp: 100, maxHp: 100,
  money: 500, bank: 200, govFund: { pueblo: 1200, orden: 1200 },
  level: 1, xp: 0, wanted: 0, hidden: false,
  weapon: 'pistol', lastAtk: 0,
  bag: { bucket_empty: 1, rope: 1, flashlight: 1, tools: 1 },
  missionProg: { m_milk: 0, m_fire: 0, m_war: 0, m_taxi: 0 },
  gpsTarget: null,
  inTaxi: false, taxiFareTarget: null,
  war: { clock: 0, owner: 'Disputa', pScore: 0, oScore: 0, lastHit: Date.now() },
  chat: [],
  remotePlayers: {},
  lots: generateCityLots(),
  entities: [],
  projectiles: []
};

// === TERRENO, RÍO, PUENTE Y BALSA ===
function buildWorld() {
  const ground = BABYLON.MeshBuilder.CreateGround('ground', { width: 220, height: 140 }, scene);
  const gMat = new BABYLON.StandardMaterial('gMat', scene);
  gMat.diffuseColor = new BABYLON.Color3(0.18, 0.25, 0.2);
  gMat.specularColor = BABYLON.Color3.Black();
  ground.material = gMat;

  const river = BABYLON.MeshBuilder.CreateGround('river', { width: 24, height: 140 }, scene);
  river.position.y = 0.08;
  const rMat = new BABYLON.StandardMaterial('rMat', scene);
  rMat.diffuseColor = new BABYLON.Color3(0.1, 0.4, 0.65);
  rMat.alpha = 0.88;
  river.material = rMat;

  const bridge = BABYLON.MeshBuilder.CreateBox('bridge', { width: 28, height: 0.7, depth: 12 }, scene);
  bridge.position.y = 0.45;
  const bMat = new BABYLON.StandardMaterial('bMat', scene);
  bMat.diffuseColor = new BABYLON.Color3(0.42, 0.43, 0.46);
  bridge.material = bMat;

  // Bandera disputable
  const pole = BABYLON.MeshBuilder.CreateCylinder('pole', { height: 7, diameter: 0.25 }, scene);
  pole.position.set(0, 3.8, 0);
  const flag = BABYLON.MeshBuilder.CreatePlane('flag', { width: 2.6, height: 1.5 }, scene);
  flag.position.set(1.3, 6.2, 0);
  const fMat = new BABYLON.StandardMaterial('fMat', scene);
  fMat.diffuseColor = new BABYLON.Color3(0.95, 0.8, 0.2);
  fMat.backFaceCulling = false;
  flag.material = fMat;
  state.flagMat = fMat;

  // Balsa de contrabando
  const raft = BABYLON.MeshBuilder.CreateBox('raft', { width: 10, height: 0.4, depth: 5 }, scene);
  raft.position.set(0, 0.2, -42);
  const raftMat = new BABYLON.StandardMaterial('raftMat', scene);
  raftMat.diffuseColor = new BABYLON.Color3(0.45, 0.28, 0.14);
  raft.material = raftMat;

  // Marcadores de zonas clave
  for (const z of KEY_ZONES) {
    const disc = BABYLON.MeshBuilder.CreateCylinder(`z_${z.id}`, { height: 0.18, diameter: z.r * 1.1 }, scene);
    disc.position.set(z.x, 0.1, z.z);
    const zm = new BABYLON.StandardMaterial(`zm_${z.id}`, scene);
    zm.diffuseColor = BABYLON.Color3.FromHexString(z.color);
    zm.alpha = 0.28;
    disc.material = zm;
  }
}

// === 128 LOTES / CASAS CON THIN INSTANCES ===
const houseMeshes = {};
function buildCityLots() {
  const box = BABYLON.MeshBuilder.CreateBox('lotProto', { width: 6.2, height: 1, depth: 6.2 }, scene);
  const mat = new BABYLON.StandardMaterial('lotMat', scene);
  mat.specularColor = BABYLON.Color3.Black();
  box.material = mat;
  houseMeshes.box = box;

  const fireProto = BABYLON.MeshBuilder.CreateSphere('fireProto', { diameter: 2.8, segments: 6 }, scene);
  const fireMat = new BABYLON.StandardMaterial('fireMat', scene);
  fireMat.emissiveColor = new BABYLON.Color3(1, 0.35, 0.05);
  fireProto.material = fireMat;
  houseMeshes.fire = fireProto;

  refreshCityInstances();
}

function refreshCityInstances() {
  const n = state.lots.length;
  const matrices = new Float32Array(n * 16);
  const colors = new Float32Array(n * 4);
  const fireMats = [];

  state.lots.forEach((lot, i) => {
    const h = lot.state === 'empty' ? 0.22 : (lot.state === 'building' ? (1.6 + lot.progress * 0.025) : (2.6 + lot.level * 1.55));
    const m = BABYLON.Matrix.Compose(
      new BABYLON.Vector3(1, h, 1),
      BABYLON.Quaternion.Identity(),
      new BABYLON.Vector3(lot.x, h / 2, lot.z)
    );
    m.copyToArray(matrices, i * 16);

    let c = [0.45, 0.48, 0.42, 1];
    if (lot.state === 'building') c = [0.85, 0.68, 0.25, 1];
    else if (lot.state === 'built') {
      const f = FACTIONS[lot.faction].rgb;
      c = [f[0] * 0.85 + 0.12, f[1] * 0.85 + 0.12, f[2] * 0.85 + 0.12, 1];
    }
    colors.set(c, i * 4);

    if (lot.burning) {
      fireMats.push(BABYLON.Matrix.Translation(lot.x, h + 1.2, lot.z));
    }
  });

  houseMeshes.box.thinInstanceSetBuffer('matrix', matrices, 16, false);
  houseMeshes.box.thinInstanceSetBuffer('color', colors, 4, false);

  if (fireMats.length) {
    const fm = new Float32Array(fireMats.length * 16);
    fireMats.forEach((m, i) => m.copyToArray(fm, i * 16));
    houseMeshes.fire.isVisible = true;
    houseMeshes.fire.thinInstanceSetBuffer('matrix', fm, 16, false);
  } else {
    houseMeshes.fire.isVisible = false;
  }
}

// === JUGADOR & CÁMARA 3RA PERSONA MÓVIL ===
const playerMesh = BABYLON.MeshBuilder.CreateCapsule('player', { height: 2.2, radius: 0.6 }, scene);
playerMesh.position.set(-78, 1.1, -8);
const pMat = new BABYLON.StandardMaterial('pMat', scene);
pMat.diffuseColor = BABYLON.Color3.FromHexString('#2ecc71');
playerMesh.material = pMat;

let camYaw = Math.PI / 2;
let camPitch = 0.34;
const camera = new BABYLON.UniversalCamera('cam', new BABYLON.Vector3(-88, 7, -8), scene);
camera.minZ = 0.3;

// === CONTROLES TÁCTILES (MOVIMIENTO RELATIVO A CÁMARA + GIRO CLAMPEADO) ===
let joyActive = false, joyId = null, joyX = 0, joyY = 0;
const joyZone = document.getElementById('joyZone');
const joyKnob = document.getElementById('joyKnob');

joyZone.addEventListener('pointerdown', e => {
  joyActive = true; joyId = e.pointerId;
  joyZone.setPointerCapture(e.pointerId);
  updateJoy(e);
});
joyZone.addEventListener('pointermove', e => { if (joyActive && e.pointerId === joyId) updateJoy(e); });
joyZone.addEventListener('pointerup', e => {
  if (e.pointerId !== joyId) return;
  joyActive = false; joyX = 0; joyY = 0;
  joyKnob.style.transform = 'translate(0px,0px)';
});
joyZone.addEventListener('pointercancel', () => { joyActive = false; joyX = 0; joyY = 0; joyKnob.style.transform = 'translate(0px,0px)'; });

function updateJoy(e) {
  const r = joyZone.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const maxR = 44;
  const d = Math.hypot(dx, dy);
  if (d > maxR) { dx = dx / d * maxR; dy = dy / d * maxR; }
  joyKnob.style.transform = `translate(${dx}px,${dy}px)`;
  joyX = dx / maxR;
  joyY = -dy / maxR; // arriba = +1
}

// Giro táctil en la zona derecha con delta clampeado (evita giro rápido accidental)
const lookZone = document.getElementById('lookZone');
let lookId = null, lastLX = 0, lastLY = 0;
lookZone.addEventListener('pointerdown', e => {
  if (lookId !== null) return;
  lookId = e.pointerId; lastLX = e.clientX; lastLY = e.clientY;
  lookZone.setPointerCapture(e.pointerId);
});
lookZone.addEventListener('pointermove', e => {
  if (e.pointerId !== lookId) return;
  const dx = Math.max(-35, Math.min(35, e.clientX - lastLX));
  const dy = Math.max(-35, Math.min(35, e.clientY - lastLY));
  lastLX = e.clientX; lastLY = e.clientY;
  camYaw += dx * 0.0052;
  camPitch = Math.max(0.14, Math.min(0.85, camPitch + dy * 0.0038));
});
lookZone.addEventListener('pointerup', e => { if (e.pointerId === lookId) lookId = null; });
lookZone.addEventListener('pointercancel', () => { lookId = null; });

// === COMBAT SYSTEM (con intercepción de rayos/proyectiles) ===
function fireWeapon(origin, dir, weaponId, ownerId, faction) {
  const w = WEAPONS[weaponId];
  if (!w) return;
  if (w.melee) {
    // Golpe cuerpo a cuerpo
    for (const ent of state.entities) {
      if (!ent.alive || ent.id === ownerId) continue;
      if (BABYLON.Vector3.Distance(origin, ent.mesh.position) <= w.range) {
        damageEntity(ent, w.dmg, ownerId, faction);
      }
    }
    return;
  }
  const mesh = BABYLON.MeshBuilder.CreateCylinder('ray', { height: 2.2, diameter: w.radius * 0.6 }, scene);
  const rm = new BABYLON.StandardMaterial('rm', scene);
  rm.emissiveColor = BABYLON.Color3.FromHexString(w.color);
  mesh.material = rm;
  mesh.position.copyFrom(origin);
  mesh.rotation.x = Math.PI / 2;
  mesh.lookAt(origin.add(dir));

  state.projectiles.push({
    mesh, pos: origin.clone(), dir: dir.normalize(),
    speed: w.speed, dmg: w.dmg, radius: w.radius,
    life: w.range / w.speed, ownerId, faction
  });
}

function updateCombat(dt) {
  // 1) Movimiento y colisión rayo vs rayo (intercepción/desvío)
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.pos.addInPlace(p.dir.scale(p.speed * dt));
    p.mesh.position.copyFrom(p.pos);
    p.life -= dt;

    let hit = false;
    // Rayo vs rayo enemigo
    for (let j = i - 1; j >= 0; j--) {
      const q = state.projectiles[j];
      if (p.faction !== q.faction && BABYLON.Vector3.Distance(p.pos, q.pos) < (p.radius + q.radius) * 1.15) {
        p.mesh.dispose(); q.mesh.dispose();
        state.projectiles.splice(i, 1);
        state.projectiles.splice(j, 1);
        if (p.ownerId === playerId || q.ownerId === playerId) toast('⚡ ¡Rayo interceptado!');
        hit = true; i--; break;
      }
    }
    if (hit) continue;

    // Rayo vs entidades
    for (const ent of state.entities) {
      if (!ent.alive || ent.id === p.ownerId) continue;
      if (ent.faction && ent.faction === p.faction && ent.type === 'soldier') continue;
      if (BABYLON.Vector3.Distance(p.pos, ent.mesh.position) < p.radius + 1.2) {
        damageEntity(ent, p.dmg, p.ownerId, p.faction);
        hit = true; break;
      }
    }

    // Rayo vs jugador
    if (!hit && p.ownerId !== playerId && p.faction !== state.faction && !state.hidden) {
      if (BABYLON.Vector3.Distance(p.pos, playerMesh.position) < p.radius + 1.1) {
        state.hp = Math.max(0, state.hp - p.dmg);
        state.war.lastHit = Date.now();
        if (state.hp <= 0) respawnPlayer();
        hit = true;
      }
    }

    if (hit || p.life <= 0) {
      p.mesh.dispose();
      state.projectiles.splice(i, 1);
    }
  }
}

function damageEntity(ent, dmg, attackerId, faction) {
  ent.hp -= dmg;
  state.war.lastHit = Date.now();
  if (ent.hp <= 0) {
    ent.alive = false;
    ent.mesh.isVisible = false;
    ent.respawn = 14;
    if (faction === 'pueblo') state.war.pScore += 10;
    if (faction === 'orden') state.war.oScore += 10;
    if (attackerId === playerId) {
      state.money += ent.reward || 50;
      state.govFund[state.faction] += Math.floor((ent.reward || 50) * 0.25);
      addXp(25);
      if (ent.type === 'cow' || ent.type === 'bull') addBag('meat', 1);
      if (ent.type === 'police') state.wanted = Math.min(5, state.wanted + 1);
      toast(`+${ent.reward || 50}$ (${ent.label})`);
    }
  }
}

function respawnPlayer() {
  const sp = FACTIONS[state.faction].spawn;
  playerMesh.position.set(sp[0], 1.1, sp[2]);
  state.hp = state.maxHp;
  state.wanted = 0;
  toast('Reapareciste en tu ciudad');
}

// === IA AUTOMÁTICA (Soldados, Policías, Ganado, Perro, Taxis) ===
function spawnEntity(type, faction, x, z, label) {
  const arch = ARCHETYPES[type];
  let mesh;
  if (type === 'taxi') mesh = BABYLON.MeshBuilder.CreateBox('taxi', { width: 2.2, height: 1.4, depth: 3.8 }, scene);
  else if (type === 'cow' || type === 'bull') mesh = BABYLON.MeshBuilder.CreateBox('animal', { width: 1.4, height: 1.4, depth: 2.2 }, scene);
  else if (type === 'dog') mesh = BABYLON.MeshBuilder.CreateBox('dog', { width: 0.7, height: 0.7, depth: 1.2 }, scene);
  else mesh = BABYLON.MeshBuilder.CreateCapsule('bot', { height: 2.2, radius: 0.55 }, scene);

  const m = new BABYLON.StandardMaterial('em', scene);
  if (type === 'taxi') m.diffuseColor = new BABYLON.Color3(0.95, 0.78, 0.12);
  else if (type === 'cow') m.diffuseColor = new BABYLON.Color3(0.92, 0.9, 0.85);
  else if (type === 'bull') m.diffuseColor = new BABYLON.Color3(0.35, 0.2, 0.15);
  else if (type === 'dog') m.diffuseColor = new BABYLON.Color3(0.65, 0.45, 0.25);
  else if (type === 'police') m.diffuseColor = new BABYLON.Color3(0.2, 0.35, 0.85);
  else m.diffuseColor = BABYLON.Color3.FromHexString(FACTIONS[faction]?.color || '#aaa');
  mesh.material = m;
  mesh.position.set(x, 1.0, z);

  state.entities.push({
    id: `${type}_${state.entities.length}`,
    type, faction, label, mesh,
    spawnX: x, spawnZ: z,
    hp: arch.hp, maxHp: arch.hp, speed: arch.speed,
    reward: arch.reward, regen: arch.regen || 0,
    alive: true, respawn: 0, cd: 0, tethered: null, tamed: false, dir: 1
  });
}

function initEntities() {
  // Soldados en el puente (guerra automática 24h)
  for (let i = 0; i < 4; i++) {
    spawnEntity('soldier', 'pueblo', -18 - i * 2, -3 + i * 2, 'Soldado P.');
    spawnEntity('soldier', 'orden',  18 + i * 2, -3 + i * 2, 'Soldado O.');
  }
  // Policías en ambas ciudades
  spawnEntity('police', 'pueblo', -44, 12, 'Policía P.');
  spawnEntity('police', 'orden',  44, -12, 'Policía O.');
  // Ganadería
  spawnEntity('cow', 'neutral', -52, 38, 'Vaca');
  spawnEntity('cow', 'neutral', -58, 42, 'Vaca');
  spawnEntity('bull', 'neutral', -50, 48, 'Toro');
  spawnEntity('dog', 'neutral', -46, 36, 'Perro');
  // Taxis bots
  spawnEntity('taxi', 'neutral', -30, -8, 'Taxi');
  spawnEntity('taxi', 'neutral', 30, 8, 'Taxi');
}

function updateAI(dt) {
  let nearBridgeP = 0, nearBridgeO = 0;
  for (const ent of state.entities) {
    if (!ent.alive) {
      ent.respawn -= dt;
      if (ent.respawn <= 0) {
        ent.alive = true; ent.hp = ent.maxHp; ent.mesh.isVisible = true;
        ent.mesh.position.set(ent.spawnX, 1.0, ent.spawnZ);
      }
      continue;
    }
    ent.cd = Math.max(0, ent.cd - dt);

    if (ent.type === 'soldier') {
      const target = state.entities.find(o => o.alive && o.type === 'soldier' && o.faction !== ent.faction);
      const goal = target ? target.mesh.position : new BABYLON.Vector3(0, 1, 0);
      const d = BABYLON.Vector3.Distance(ent.mesh.position, goal);
      if (d > 14) {
        const step = goal.subtract(ent.mesh.position).normalize().scale(ent.speed * dt);
        ent.mesh.position.addInPlace(step);
      }
      if (target && d < 26 && ent.cd <= 0) {
        fireWeapon(ent.mesh.position.add(new BABYLON.Vector3(0, 0.5, 0)), target.mesh.position.subtract(ent.mesh.position), 'pistol', ent.id, ent.faction);
        ent.cd = 1.45;
      }
      if (Math.abs(ent.mesh.position.x) < 12 && Math.abs(ent.mesh.position.z) < 8) {
        if (ent.faction === 'pueblo') nearBridgeP++; else nearBridgeO++;
      }
    } else if (ent.type === 'police') {
      if (state.wanted > 0 && !state.hidden && BABYLON.Vector3.Distance(ent.mesh.position, playerMesh.position) < 36) {
        const dir = playerMesh.position.subtract(ent.mesh.position).normalize();
        ent.mesh.position.addInPlace(dir.scale(ent.speed * dt));
        if (ent.cd <= 0 && BABYLON.Vector3.Distance(ent.mesh.position, playerMesh.position) < 22) {
          fireWeapon(ent.mesh.position.add(new BABYLON.Vector3(0, 0.5, 0)), dir, 'pistol', ent.id, 'police');
          ent.cd = 1.2;
        }
      }
    } else if (ent.type === 'taxi') {
      ent.mesh.position.z += ent.speed * ent.dir * dt * 0.55;
      if (ent.mesh.position.z > 40) ent.dir = -1;
      if (ent.mesh.position.z < -40) ent.dir = 1;
    } else if (ent.type === 'dog' && ent.tamed) {
      const d = BABYLON.Vector3.Distance(ent.mesh.position, playerMesh.position);
      if (d > 4.5) ent.mesh.position.addInPlace(playerMesh.position.subtract(ent.mesh.position).normalize().scale(ent.speed * dt));
    } else if (ent.tethered) {
      const d = Math.hypot(ent.mesh.position.x - ent.tethered.x, ent.mesh.position.z - ent.tethered.z);
      if (d > 4) ent.mesh.position.x += (ent.tethered.x - ent.mesh.position.x) * dt;
    }
  }

  // Bandera disputable del puente
  if (nearBridgeP > nearBridgeO) {
    state.war.owner = 'Pueblo';
    state.flagMat.diffuseColor = BABYLON.Color3.FromHexString('#2ecc71');
  } else if (nearBridgeO > nearBridgeP) {
    state.war.owner = 'Orden';
    state.flagMat.diffuseColor = BABYLON.Color3.FromHexString('#3498db');
  }

  // Misión de permanencia en el puente
  if (Math.abs(playerMesh.position.x) < 12 && Math.abs(playerMesh.position.z) < 8) {
    state.missionProg.m_war = Math.min(10, state.missionProg.m_war + dt);
  }
}

// === INTERACCIONES (Casas, Incendios, Vacas, Perro, Taxi, Escondite) ===
function handleAction() {
  const p = playerMesh.position;
  // 1) Casas / lotes cercanos
  let nearLot = null, bestD = 9;
  for (const lot of state.lots) {
    const d = Math.hypot(p.x - lot.x, p.z - lot.z);
    if (d < bestD) { bestD = d; nearLot = lot; }
  }
  if (nearLot) {
    if (nearLot.burning) {
      nearLot.burning = false;
      state.money += 120;
      state.missionProg.m_fire = 1;
      refreshCityInstances();
      net.postLot(nearLot);
      return toast('🔥 ¡Incendio apagado! +$120');
    }
    if (nearLot.state === 'empty' && state.money >= 150) {
      state.money -= 150;
      nearLot.state = 'building'; nearLot.progress = 35; nearLot.owner = state.name;
      refreshCityInstances(); net.postLot(nearLot);
      return toast('🏠 Lote comprado y en construcción (-$150)');
    }
    if (nearLot.state === 'building') {
      nearLot.progress += 35;
      if (nearLot.progress >= 100) { nearLot.state = 'built'; nearLot.level = 1; nearLot.progress = 100; }
      refreshCityInstances(); net.postLot(nearLot);
      return toast(`🔨 Obra avanzada: ${nearLot.progress}%`);
    }
    if (nearLot.state === 'built' && nearLot.level < 3 && state.money >= 180) {
      state.money -= 180; nearLot.level++;
      state.missionProg.m_fire = 1;
      refreshCityInstances(); net.postLot(nearLot);
      return toast(`🛡 Casa mejorada a Nivel ${nearLot.level}`);
    }
  }

  // 2) Entidades (vaca, perro, taxi)
  for (const ent of state.entities) {
    if (!ent.alive) continue;
    if (BABYLON.Vector3.Distance(p, ent.mesh.position) < 6) {
      if (ent.type === 'cow') {
        if ((state.bag.bucket_empty || 0) > 0) {
          state.bag.bucket_empty--; addBag('bucket_milk', 1);
          state.missionProg.m_milk = 1;
          return toast('🥛 Ordeñaste la vaca (+Balde de leche)');
        }
        if ((state.bag.rope || 0) > 0 && !ent.tethered) {
          ent.tethered = { x: p.x, z: p.z };
          return toast('🪢 Vaca atada con cuerda');
        }
      }
      if (ent.type === 'dog' && !ent.tamed) {
        ent.tamed = true;
        return toast('🐕 ¡Perro domesticado! Ahora te sigue');
      }
      if (ent.type === 'taxi') {
        state.inTaxi = !state.inTaxi;
        if (state.inTaxi) {
          state.taxiFareTarget = KEY_ZONES[Math.floor(Math.random() * KEY_ZONES.length)];
          state.gpsTarget = state.taxiFareTarget;
          return toast(`🚕 Carrera a ${state.taxiFareTarget.name}`);
        }
        return toast('Bajaste del taxi');
      }
    }
  }

  // 3) Zonas clave (escondite / tienda / hospital)
  for (const z of KEY_ZONES) {
    if (Math.hypot(p.x - z.x, p.z - z.z) < z.r) {
      if (z.type === 'hospital') { state.hp = state.maxHp; return toast('🏥 Curado al 100%'); }
      if (z.type === 'shop') { openPhone('shop'); return; }
      if (z.type === 'hide') { toggleHide(); return; }
    }
  }
  toast('Nada interactivo cerca');
}

function toggleHide() {
  state.hidden = !state.hidden;
  playerMesh.visibility = state.hidden ? 0.35 : 1;
  toast(state.hidden ? '🕳 Oculto (evades policía/PvP)' : 'Visible nuevamente');
}

// === POOL DE ETIQUETAS 3D ===
const labelLayer = document.getElementById('labelLayer');
const labelPool = Array.from({ length: 12 }, () => {
  const el = document.createElement('div');
  el.className = 'tag3d';
  labelLayer.appendChild(el);
  return el;
});

function updateLabels() {
  let idx = 0;
  const w = engine.getRenderWidth(), h = engine.getRenderHeight();
  const mat = scene.getTransformMatrix();
  for (const ent of state.entities) {
    if (!ent.alive || idx >= labelPool.length) continue;
    const d = BABYLON.Vector3.Distance(playerMesh.position, ent.mesh.position);
    if (d > 26) continue;
    const pos = BABYLON.Vector3.Project(
      ent.mesh.position.add(new BABYLON.Vector3(0, 2.2, 0)),
      BABYLON.Matrix.Identity(), mat, new BABYLON.Viewport(0, 0, w, h)
    );
    if (pos.z > 0 && pos.z < 1) {
      const el = labelPool[idx++];
      el.style.display = 'block';
      el.style.left = `${pos.x / w * window.innerWidth}px`;
      el.style.top = `${pos.y / h * window.innerHeight}px`;
      el.textContent = `${ent.label} (${Math.ceil(ent.hp)})`;
    }
  }
  for (; idx < labelPool.length; idx++) labelPool[idx].style.display = 'none';
}

// === MINIMAPA CIRCULAR GIRATORIO (sin texto, con decluttering) ===
const miniCtx = document.getElementById('minimap').getContext('2d');
function drawMinimap() {
  const W = 208, C = W / 2, scale = 1.65;
  miniCtx.clearRect(0, 0, W, W);
  miniCtx.save();
  miniCtx.beginPath(); miniCtx.arc(C, C, C - 3, 0, Math.PI * 2); miniCtx.clip();
  miniCtx.fillStyle = '#0c1520'; miniCtx.fillRect(0, 0, W, W);

  // Rotar mapa según orientación de cámara (jugador siempre mira hacia arriba)
  miniCtx.translate(C, C);
  miniCtx.rotate(camYaw - Math.PI / 2);

  const px = playerMesh.position.x, pz = playerMesh.position.z;
  // Río
  miniCtx.fillStyle = 'rgba(30,110,180,.55)';
  miniCtx.fillRect((-12 - px) * scale, (-70 - pz) * scale, 24 * scale, 140 * scale);
  // Puente
  miniCtx.fillStyle = '#7f8c8d';
  miniCtx.fillRect((-14 - px) * scale, (-6 - pz) * scale, 28 * scale, 12 * scale);

  // Casas (decluttering: oculta lotes vacíos en minimapa)
  for (const l of state.lots) {
    if (l.state === 'empty' && !l.burning) continue;
    const x = (l.x - px) * scale, z = (l.z - pz) * scale;
    if (Math.hypot(x, z) > C) continue;
    miniCtx.fillStyle = l.burning ? '#ff4d2e' : (l.faction === 'pueblo' ? 'rgba(46,204,113,.65)' : 'rgba(52,152,219,.65)');
    miniCtx.fillRect(x - 3, z - 3, 6, 6);
  }

  // Entidades cercanas (solo iconos vectoriales)
  for (const e of state.entities) {
    if (!e.alive) continue;
    const x = (e.mesh.position.x - px) * scale, z = (e.mesh.position.z - pz) * scale;
    if (Math.hypot(x, z) > C) continue;
    miniCtx.fillStyle = e.type === 'taxi' ? '#f1c40f' : (e.type === 'police' ? '#5dade2' : (e.faction === 'pueblo' ? '#2ecc71' : '#e74c3c'));
    miniCtx.beginPath(); miniCtx.arc(x, z, 3.2, 0, Math.PI * 2); miniCtx.fill();
  }
  miniCtx.restore();

  // Triángulo central del jugador (siempre apunta arriba)
  miniCtx.fillStyle = '#fff';
  miniCtx.beginPath();
  miniCtx.moveTo(C, C - 8); miniCtx.lineTo(C - 5, C + 6); miniCtx.lineTo(C + 5, C + 6);
  miniCtx.closePath(); miniCtx.fill();
}

// === MAPA GRANDE CON LEYENDA Y FILTROS ===
function drawBigMap() {
  const c = document.getElementById('bigMapCanvas'), ctx = c.getContext('2d');
  const W = c.width, H = c.height;
  ctx.fillStyle = '#0b1420'; ctx.fillRect(0, 0, W, H);
  const toX = x => W / 2 + x * 1.65;
  const toY = z => H / 2 + z * 2.1;

  ctx.fillStyle = '#1b5f96'; ctx.fillRect(toX(-12), 0, 24 * 1.65, H);
  ctx.fillStyle = '#888'; ctx.fillRect(toX(-14), toY(-6), 28 * 1.65, 12 * 2.1);

  const showH = document.getElementById('fltHouses').checked;
  const showE = document.getElementById('fltEmpty').checked;
  const showHide = document.getElementById('fltHide').checked;
  const showU = document.getElementById('fltUnits').checked;

  for (const l of state.lots) {
    if (l.state === 'empty' && !showE) continue;
    if (l.state !== 'empty' && !showH) continue;
    ctx.fillStyle = l.burning ? '#ff4d2e' : (l.state === 'empty' ? '#555' : (l.faction === 'pueblo' ? '#2ecc71' : '#3498db'));
    ctx.fillRect(toX(l.x) - 3, toY(l.z) - 3, 6, 6);
  }
  for (const z of KEY_ZONES) {
    if (z.type === 'hide' && !showHide) continue;
    ctx.fillStyle = z.color;
    ctx.beginPath(); ctx.arc(toX(z.x), toY(z.z), 4.5, 0, Math.PI * 2); ctx.fill();
  }
  if (showU) {
    for (const e of state.entities) {
      if (!e.alive) continue;
      ctx.fillStyle = e.type === 'taxi' ? '#f1c40f' : '#fff';
      ctx.fillRect(toX(e.mesh.position.x) - 2, toY(e.mesh.position.z) - 2, 4, 4);
    }
  }
  ctx.fillStyle = '#ff0';
  ctx.beginPath(); ctx.arc(toX(playerMesh.position.x), toY(playerMesh.position.z), 5, 0, Math.PI * 2); ctx.fill();
}

// === TELÉFONO / HUD ===
function addBag(id, n) { state.bag[id] = (state.bag[id] || 0) + n; }
function addXp(n) {
  state.xp += n;
  if (state.xp >= state.level * 100) { state.xp = 0; state.level++; toast(`⬆ ¡Nivel ${state.level}!`); }
}
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.style.display = 'block';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.style.display = 'none', 2300);
}

window.closeModals = () => document.querySelectorAll('.modal').forEach(m => m.classList.remove('open'));
window.openPhone = (tab = 'bag') => {
  closeModals();
  document.getElementById('phoneModal').classList.add('open');
  renderPhoneTab(tab);
};

function renderPhoneTab(tab) {
  const body = document.getElementById('phoneBody');
  if (tab === 'bag') {
    body.innerHTML = Object.entries(state.bag).filter(([,v]) => v > 0).map(([k, v]) =>
      `<div class="listItem"><span>${ITEMS[k]?.name || k} x${v}</span><button class="ui" onclick="sellItem('${k}')">Vender $${ITEMS[k]?.price || 20}</button></div>`
    ).join('') || '<p style="font-size:12px;opacity:.7">Bolsa vacía</p>';
  } else if (tab === 'shop') {
    body.innerHTML = Object.values(ITEMS).map(it =>
      `<div class="listItem"><span>${it.name}</span><button class="ui primary" onclick="buyItem('${it.id}')">Comprar $${it.price}</button></div>`
    ).join('');
  } else if (tab === 'bank') {
    body.innerHTML = `<div class="listItem"><span>Efectivo: <b>$${state.money}</b></span><span>Banco: <b>$${state.bank}</b></span></div>
      <div class="listItem"><span>Fondo Pueblo: $${state.govFund.pueblo}</span><span>Fondo Orden: $${state.govFund.orden}</span></div>
      <div class="row"><input id="txTo" placeholder="Apodo destino" style="flex:1"><input id="txAmt" type="number" value="50" style="width:76px"><button class="ui primary" onclick="doTransfer()">Enviar</button></div>`;
  } else if (tab === 'missions') {
    body.innerHTML = DAILY_MISSIONS.map(m => {
      const prog = Math.floor(state.missionProg[m.id] || 0);
      const done = prog >= m.target;
      return `<div class="listItem"><span>${m.title}<br><small>${prog}/${m.target} · +$${m.reward}</small></span>
      ${done ? `<button class="ui primary" onclick="claimMission('${m.id}',${m.reward})">Cobrar</button>` : '<span>En curso</span>'}</div>`;
    }).join('');
  } else if (tab === 'social') {
    const msgs = state.chat.slice(-8).map(c => `<div class="listItem"><span><b>${c.name}</b>: ${c.text}</span></div>`).join('');
    body.innerHTML = `<div class="row"><input id="chatInp" placeholder="Mensaje global..." style="flex:1"><button class="ui primary" onclick="sendChat()">Enviar</button></div>${msgs}`;
  } else if (tab === 'gps') {
    body.innerHTML = KEY_ZONES.map(z =>
      `<div class="listItem"><span>${z.name}</span><button class="ui blue" onclick="setGps('${z.id}')">Ir</button></div>`
    ).join('');
  }
}

window.buyItem = id => {
  const it = ITEMS[id]; if (!it || state.money < it.price) return toast('Dinero insuficiente');
  state.money -= it.price; addBag(id, 1); toast(`Compraste ${it.name}`); renderPhoneTab('shop');
};
window.sellItem = id => {
  if (!state.bag[id]) return;
  state.bag[id]--; state.money += ITEMS[id]?.price || 20; toast(`Vendiste ${ITEMS[id]?.name || id}`); renderPhoneTab('bag');
};
window.doTransfer = () => {
  const to = document.getElementById('txTo').value.trim();
  const amt = parseInt(document.getElementById('txAmt').value, 10) || 0;
  if (!to || amt <= 0 || state.money < amt) return toast('Datos inválidos');
  state.money -= amt; net.transferMoney(to, amt); toast(`Enviados $${amt} a ${to}`); renderPhoneTab('bank');
};
window.claimMission = (id, rew) => {
  state.money += rew; state.missionProg[id] = 0; addXp(40); toast(`+$${rew} misión completada`); renderPhoneTab('missions');
};
window.sendChat = () => {
  const txt = document.getElementById('chatInp').value.trim();
  if (!txt) return;
  state.chat.push({ name: state.name, faction: state.faction, text: txt });
  net.postChat(state.name, state.faction, txt);
  renderPhoneTab('social');
};
window.setGps = id => {
  state.gpsTarget = KEY_ZONES.find(z => z.id === id);
  closeModals(); toast(`GPS -> ${state.gpsTarget.name}`);
};

// === BOTONES ===
document.querySelectorAll('[data-fac]').forEach(btn => {
  btn.onclick = () => {
    state.name = document.getElementById('inpName').value.trim() || 'Jugador';
    state.faction = btn.dataset.fac;
    pMat.diffuseColor = BABYLON.Color3.FromHexString(FACTIONS[state.faction].color);
    const sp = FACTIONS[state.faction].spawn;
    playerMesh.position.set(sp[0], 1.1, sp[2]);
    camYaw = state.faction === 'pueblo' ? Math.PI / 2 : -Math.PI / 2;
    state.started = true;
    closeModals();
    toast(`Bienvenido ${state.name} (${FACTIONS[state.faction].name})`);
  };
});

document.getElementById('miniWrap').onclick = () => { closeModals(); document.getElementById('mapModal').classList.add('open'); drawBigMap(); };
['fltHouses','fltEmpty','fltHide','fltUnits'].forEach(id => document.getElementById(id).onchange = drawBigMap);
document.getElementById('btnPhone').onclick = () => openPhone('bag');
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => renderPhoneTab(b.dataset.tab));
document.getElementById('btnAct').onclick = handleAction;
document.getElementById('btnHide').onclick = toggleHide;
document.getElementById('btnJump').onclick = () => { playerMesh.position.y += 1.2; setTimeout(() => playerMesh.position.y = 1.1, 280); };
document.getElementById('btnWpn').onclick = () => {
  const keys = Object.keys(WEAPONS);
  state.weapon = keys[(keys.indexOf(state.weapon) + 1) % keys.length];
  document.getElementById('wpnVal').textContent = WEAPONS[state.weapon].name;
};
document.getElementById('btnAtk').onclick = () => {
  const now = performance.now() / 1000;
  const w = WEAPONS[state.weapon];
  if (now - state.lastAtk < w.cd) return;
  state.lastAtk = now;
  const dir = camera.getDirection(BABYLON.Axis.Z);
  dir.y = 0; dir.normalize();
  fireWeapon(playerMesh.position.add(new BABYLON.Vector3(0, 0.5, 0)), dir, state.weapon, playerId, state.faction);
};

// === SINCRONIZACIÓN FIREBASE ===
net.listen('chat/global', data => { state.chat = Object.values(data).slice(-12); });
net.listen('world/war', data => { if (data.pScore !== undefined) Object.assign(state.war, data); });
net.listen('world/lots', data => {
  Object.entries(data).forEach(([id, v]) => {
    const l = state.lots.find(x => x.id === id);
    if (l) Object.assign(l, v);
  });
  refreshCityInstances();
});

// === LOOP PRINCIPAL ===
buildWorld();
buildCityLots();
initEntities();

let syncTimer = 0;
engine.runRenderLoop(() => {
  const dt = Math.min(0.05, engine.getDeltaTime() / 1000);
  if (state.started) {
    // Movimiento ESTRICTAMENTE relativo a la dirección de la cámara
    const fwd = camera.getDirection(BABYLON.Axis.Z);
    fwd.y = 0; fwd.normalize();
    const right = BABYLON.Vector3.Cross(BABYLON.Axis.Y, fwd).normalize();

    const speed = state.inTaxi ? 16 : 9.2;
    const move = fwd.scale(joyY).add(right.scale(joyX));
    if (move.lengthSquared() > 0.001) {
      move.normalize();
      playerMesh.position.addInPlace(move.scale(speed * dt));
      playerMesh.position.x = Math.max(-105, Math.min(105, playerMesh.position.x));
      playerMesh.position.z = Math.max(-64, Math.min(64, playerMesh.position.z));
      playerMesh.rotation.y = Math.atan2(move.x, move.z);
    }

    // Taxi GPS llegada
    if (state.inTaxi && state.taxiFareTarget) {
      if (Math.hypot(playerMesh.position.x - state.taxiFareTarget.x, playerMesh.position.z - state.taxiFareTarget.z) < 8) {
        state.money += 140; state.missionProg.m_taxi = 1;
        state.taxiFareTarget = null; state.gpsTarget = null;
        toast('🚕 ¡Pasajero entregado! +$140');
      }
    }

    updateCombat(dt);
    updateAI(dt);
  }

  // Cámara orbital detrás del jugador
  const dist = 12.5;
  const cx = playerMesh.position.x - Math.sin(camYaw) * Math.cos(camPitch) * dist;
  const cy = playerMesh.position.y + 3.2 + Math.sin(camPitch) * dist;
  const cz = playerMesh.position.z - Math.cos(camYaw) * Math.cos(camPitch) * dist;
  camera.position.set(cx, cy, cz);
  camera.setTarget(playerMesh.position.add(new BABYLON.Vector3(0, 1.5, 0)));

  // HUD
  document.getElementById('playerTitle').textContent = `${state.name} · ${FACTIONS[state.faction].name}`;
  document.getElementById('hpBar').style.width = `${(state.hp / state.maxHp) * 100}%`;
  document.getElementById('moneyVal').textContent = state.money;
  document.getElementById('lvVal').textContent = state.level;
  document.getElementById('wanted').textContent = '★'.repeat(state.wanted);
  state.war.clock += dt;
  const mins = Math.floor(state.war.clock / 60) % 60, secs = Math.floor(state.war.clock) % 60;
  document.getElementById('warClock').textContent = `${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}`;
  document.getElementById('flagOwner').textContent = state.war.owner;
  document.getElementById('pScore').textContent = state.war.pScore;
  document.getElementById('oScore').textContent = state.war.oScore;

  // GPS guía direccional
  const gpsEl = document.getElementById('gpsArrow');
  if (state.gpsTarget) {
    const d = Math.round(Math.hypot(state.gpsTarget.x - playerMesh.position.x, state.gpsTarget.z - playerMesh.position.z));
    gpsEl.style.display = 'block';
    gpsEl.textContent = `➤ ${state.gpsTarget.name} (${d}m)`;
  } else gpsEl.style.display = 'none';

  syncTimer += dt;
  if (syncTimer > 0.6 && state.started) {
    syncTimer = 0;
    net.syncPlayer({ name: state.name, faction: state.faction, x: +playerMesh.position.x.toFixed(1), z: +playerMesh.position.z.toFixed(1), hp: state.hp });
  }

  drawMinimap();
  updateLabels();
  scene.render();
});

window.addEventListener('resize', () => engine.resize());
