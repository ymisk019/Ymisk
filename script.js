/* ============================================================================
   VICE DISTRICT — Open World Game Engine
   Pure HTML/CSS/JS + Three.js (rendering only, no game-logic dependency)
   Organized as ES6 classes. Single entry point at bottom: new Game().init()
   ============================================================================ */

'use strict';

/* ============================== UTILITIES ================================ */
const Utils = {
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  lerp: (a, b, t) => a + (b - a) * t,
  rand: (min, max) => min + Math.random() * (max - min),
  randInt: (min, max) => Math.floor(Utils.rand(min, max + 1)),
  dist2D: (a, b) => Math.hypot(a.x - b.x, a.z - b.z),
  angleLerp(a, b, t) {
    let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return a + diff * t;
  },
  uid: () => Math.random().toString(36).slice(2, 10)
};

/* ============================== AUDIO MANAGER ============================= */
/* Uses Web Audio API oscillators/noise buffers so the project needs NO external
   mp3/wav assets. For richer sound, swap generateTone/generateNoise calls with
   real <audio> files (see README for recommended free asset libraries). */
class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.musicNodes = [];
    this.musicPlaying = false;
    this.volumes = { master: 0.7, music: 0.5, sfx: 0.8 };
  }

  init() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyVolumes();
    } catch (e) { console.warn('AudioManager: Web Audio unavailable', e); }
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  applyVolumes() {
    if (!this.ctx) return;
    this.masterGain.gain.value = this.volumes.master;
    this.musicGain.gain.value = this.volumes.music;
    this.sfxGain.gain.value = this.volumes.sfx;
  }

  setVolume(type, value01) { this.volumes[type] = value01; this.applyVolumes(); }

  /* Simple synthesized tone -- used for UI blips, gunshots, engine, footsteps */
  playTone({ freq = 440, duration = 0.15, type = 'sine', gain = 0.3, sweepTo = null }) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    if (sweepTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, sweepTo), this.ctx.currentTime + duration);
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    osc.connect(g); g.connect(this.sfxGain);
    osc.start(); osc.stop(this.ctx.currentTime + duration);
  }

  playNoise({ duration = 0.2, gain = 0.3, filterFreq = 1000 }) {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    noise.connect(filter); filter.connect(g); g.connect(this.sfxGain);
    noise.start(); noise.stop(this.ctx.currentTime + duration);
  }

  gunshot() { this.playNoise({ duration: 0.12, gain: 0.6, filterFreq: 4000 }); this.playTone({ freq: 120, duration: 0.08, type: 'square', gain: 0.4 }); }
  footstep() { this.playNoise({ duration: 0.08, gain: 0.15, filterFreq: 500 }); }
  jump() { this.playTone({ freq: 300, duration: 0.15, type: 'triangle', gain: 0.3, sweepTo: 500 }); }
  land() { this.playNoise({ duration: 0.1, gain: 0.25, filterFreq: 300 }); }
  hit() { this.playTone({ freq: 200, duration: 0.2, type: 'sawtooth', gain: 0.4, sweepTo: 80 }); }
  uiClick() { this.playTone({ freq: 600, duration: 0.08, type: 'sine', gain: 0.2, sweepTo: 800 }); }
  pickupMoney() { this.playTone({ freq: 700, duration: 0.12, type: 'sine', gain: 0.3, sweepTo: 1100 }); }
  siren() { this.playTone({ freq: 500, duration: 0.5, type: 'sine', gain: 0.15, sweepTo: 900 }); }

  /* Ambient background music: a soft evolving pad loop built from oscillators */
  startMusic() {
    if (!this.ctx || this.musicPlaying) return;
    this.musicPlaying = true;
    const notes = [130.81, 164.81, 196.00, 246.94]; // Cm chord tones
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.value = 0.05;
      osc.connect(g); g.connect(this.musicGain);
      osc.start();
      this.musicNodes.push({ osc, g });
      // slow LFO-like volume drift
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.05 + i * 0.02;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 0.03;
      lfo.connect(lfoGain); lfoGain.connect(g.gain);
      lfo.start();
      this.musicNodes.push({ osc: lfo, g: lfoGain });
    });
  }

  stopMusic() {
    this.musicNodes.forEach(n => { try { n.osc.stop(); } catch (e) {} });
    this.musicNodes = [];
    this.musicPlaying = false;
  }
}

/* ============================== SAVE MANAGER =============================== */
class SaveManager {
  static KEY = 'vice_district_save_v1';

  static save(state) {
    try {
      localStorage.setItem(SaveManager.KEY, JSON.stringify(state));
      return true;
    } catch (e) { console.warn('Save failed', e); return false; }
  }

  static load() {
    try {
      const raw = localStorage.getItem(SaveManager.KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { console.warn('Load failed', e); return null; }
  }

  static hasSave() { return !!localStorage.getItem(SaveManager.KEY); }
  static clear() { localStorage.removeItem(SaveManager.KEY); }
}

/* ============================== DEVICE / INPUT MANAGER ===================== */
/* Detects desktop vs mobile, wires keyboard/mouse OR multitouch joysticks,
   and exposes a unified `state` object the rest of the game reads each frame. */
class InputManager {
  constructor(game) {
    this.game = game;
    this.isMobile = this.detectMobile();
    this.state = {
      moveX: 0, moveY: 0,      // -1..1 from WASD or left joystick
      lookX: 0, lookY: 0,      // mouse delta or right joystick
      run: false, jump: false, shoot: false, aim: false,
      enter: false, interact: false,
      accelerate: false, brake: false, handbrake: false,
      pausePressed: false
    };
    this._jumpLatch = false;
    this._enterLatch = false;
    this._interactLatch = false;
    this._pauseLatch = false;

    this.touchPoints = {}; // active touches by identifier
    this.moveJoystick = { active: false, id: null, baseX: 0, baseY: 0, dx: 0, dy: 0 };
    this.camJoystick = { active: false, id: null, baseX: 0, baseY: 0, dx: 0, dy: 0 };

    this.pointerLocked = false;
  }

  detectMobile() {
    const ua = navigator.userAgent || '';
    const uaMobile = /Android|iPhone|iPad|iPod|Mobile|BlackBerry|IEMobile/i.test(ua);
    const coarsePointer = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const noHover = window.matchMedia && window.matchMedia('(hover: none)').matches;
    const smallScreen = Math.min(window.innerWidth, window.innerHeight) < 820 && ('ontouchstart' in window);
    return uaMobile || (coarsePointer && noHover) || smallScreen;
  }

  init() {
    this.setupKeyboardMouse();
    this.setupTouch();
    this.applyControlVisibility();

    // Re-check device on resize / orientation change without reload
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        this.isMobile = this.detectMobile();
        this.applyControlVisibility();
        this.game.onResize();
      }, 120);
    });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => {
        this.isMobile = this.detectMobile();
        this.applyControlVisibility();
        this.game.onResize();
      }, 150);
    });
  }

  applyControlVisibility() {
    const mobileEl = document.getElementById('mobile-controls');
    if (this.isMobile) mobileEl.classList.remove('hidden');
    else mobileEl.classList.add('hidden');
  }

  /* ---------------- Keyboard & Mouse (desktop) ---------------- */
  setupKeyboardMouse() {
    this.keys = {};
    window.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (e.code === 'Escape') this._pauseLatch = true;
      if (e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });

    const canvas = document.getElementById('game-canvas');
    canvas.addEventListener('mousedown', (e) => {
      if (this.isMobile) return;
      if (e.button === 0) this.state.shoot = true;
      if (e.button === 2) this.state.aim = true;
      if (!this.pointerLocked && this.game.state === 'playing') canvas.requestPointerLock?.();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.state.shoot = false;
      if (e.button === 2) this.state.aim = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === canvas;
    });

    window.addEventListener('mousemove', (e) => {
      if (this.isMobile) return;
      if (this.pointerLocked) {
        this.state.lookX = e.movementX || 0;
        this.state.lookY = e.movementY || 0;
      }
    });
  }

  /* ---------------- Touch (mobile) with true multitouch ---------------- */
  setupTouch() {
    const bindJoystick = (zoneEl, thumbEl, joystick) => {
      const start = (e) => {
        const t = e.changedTouches[0];
        const rect = zoneEl.getBoundingClientRect();
        joystick.active = true;
        joystick.id = t.identifier;
        joystick.baseX = rect.left + rect.width / 2;
        joystick.baseY = rect.top + rect.height / 2;
        joystick.dx = 0; joystick.dy = 0;
      };
      const move = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier !== joystick.id) continue;
          let dx = t.clientX - joystick.baseX;
          let dy = t.clientY - joystick.baseY;
          const max = 45;
          const mag = Math.hypot(dx, dy);
          if (mag > max) { dx = dx / mag * max; dy = dy / mag * max; }
          joystick.dx = dx; joystick.dy = dy;
          thumbEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        }
      };
      const end = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier !== joystick.id) continue;
          joystick.active = false; joystick.id = null; joystick.dx = 0; joystick.dy = 0;
          thumbEl.style.transform = `translate(-50%, -50%)`;
        }
      };
      zoneEl.addEventListener('touchstart', (e) => { e.preventDefault(); start(e); }, { passive: false });
      window.addEventListener('touchmove', (e) => { move(e); }, { passive: true });
      window.addEventListener('touchend', end, { passive: true });
      window.addEventListener('touchcancel', end, { passive: true });
    };

    bindJoystick(document.getElementById('joystick-move'), document.getElementById('joystick-move-thumb'), this.moveJoystick);
    bindJoystick(document.getElementById('joystick-cam'), document.getElementById('joystick-cam-thumb'), this.camJoystick);

    /* Momentary buttons -- each is independent so multiple can be held together */
    const bindHold = (id, onDown, onUp) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('touchstart', (e) => { e.preventDefault(); onDown(); }, { passive: false });
      el.addEventListener('touchend', (e) => { e.preventDefault(); onUp && onUp(); }, { passive: false });
      el.addEventListener('touchcancel', () => { onUp && onUp(); });
      // also support mouse for testing on desktop-with-touch-emulation
      el.addEventListener('mousedown', onDown);
      el.addEventListener('mouseup', () => onUp && onUp());
    };

    bindHold('btn-m-jump', () => { this._jumpLatch = true; });
    bindHold('btn-m-run', () => { this.state.run = true; }, () => { this.state.run = false; });
    bindHold('btn-m-shoot', () => { this.state.shoot = true; }, () => { this.state.shoot = false; });
    bindHold('btn-m-enter', () => { this._enterLatch = true; });
    bindHold('btn-m-exit', () => { this._enterLatch = true; });
    bindHold('btn-m-interact', () => { this._interactLatch = true; });
    bindHold('btn-m-accelerate', () => { this.state.accelerate = true; }, () => { this.state.accelerate = false; });
    bindHold('btn-m-brake', () => { this.state.brake = true; }, () => { this.state.brake = false; });
    bindHold('btn-m-handbrake', () => { this.state.handbrake = true; }, () => { this.state.handbrake = false; });
  }

  /* Called once per frame by Game to consolidate raw input into `state` */
  update() {
    const s = this.state;
    if (this.isMobile) {
      const mv = this.moveJoystick;
      s.moveX = Utils.clamp(mv.dx / 45, -1, 1);
      s.moveY = Utils.clamp(mv.dy / 45, -1, 1);
      const cm = this.camJoystick;
      s.lookX = (cm.dx / 45) * 2.2;
      s.lookY = (cm.dy / 45) * 2.2;
    } else {
      let mx = 0, my = 0;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) my -= 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) my += 1;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) mx -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) mx += 1;
      s.moveX = mx; s.moveY = my;
      s.run = !!this.keys['ShiftLeft'] || !!this.keys['ShiftRight'];
      if (this.keys['Space'] && !this._jumpLatch) this._jumpLatch = true;
      if (this.keys['KeyE'] && !this._enterKeyDown) { this._enterLatch = true; this._enterKeyDown = true; }
      if (!this.keys['KeyE']) this._enterKeyDown = false;
      if (this.keys['KeyF'] && !this._interactKeyDown) { this._interactLatch = true; this._interactKeyDown = true; }
      if (!this.keys['KeyF']) this._interactKeyDown = false;
      s.accelerate = !!this.keys['KeyW'] || !!this.keys['ArrowUp'];
      s.brake = !!this.keys['KeyS'] || !!this.keys['ArrowDown'];
      s.handbrake = !!this.keys['Space'];
    }

    s.jump = this._jumpLatch; this._jumpLatch = false;
    s.enter = this._enterLatch; this._enterLatch = false;
    s.interact = this._interactLatch; this._interactLatch = false;
    const pausePressed = this._pauseLatch; this._pauseLatch = false;
    return { pausePressed };
  }

  resetLookDelta() { this.state.lookX = 0; this.state.lookY = 0; }
}

/* ============================== WORLD ====================================== */
/* Builds the city: ground, road grid, buildings, skybox, lighting, weather.
   PERFORMANCE: every static piece of the world (ground, roads, road lines,
   buildings, lamp poles) is merged into ONE single BufferGeometry/Mesh using
   per-vertex colors, instead of one Mesh per object. A separate tiny second
   mesh holds only the "lit" parts (windows + lamp bulbs) so their glow can
   still brighten at night. That's 2 draw calls for the entire city instead
   of several hundred -- by far the heaviest cost on low-end phones/laptops
   was the sheer number of separate draw calls + per-object shadow casters. */
class World {
  constructor(scene) {
    this.scene = scene;
    this.buildings = []; // AABB-only collision data: {minX,maxX,minZ,maxZ} -- no mesh needed
    this.roadY = 0.01;
    this.citySize = 300; // smaller world footprint -- fewer buildings/road tiles to build & merge
    this.blockSize = 40;
    this.rainParticles = null;
    this.fogEnabled = false;
    this.weather = 'sunny';
    this._parts = [];      // structural geometries to merge into this.mainMesh
    this._glowParts = [];  // "lit" geometries to merge into this.glowMesh
  }

  build() {
    this.buildGround();
    this.buildRoads();
    this.buildBuildings();
    this.buildProps();
    this.finalizeMeshes();
    this.setupLighting();
    this.setupSky();
  }

  /* Bake a flat color into every vertex of a geometry (geometry must already
     be positioned/rotated via .translate()/.rotateX() etc before calling). */
  _tagColor(geo, hexColor) {
    const c = new THREE.Color(hexColor);
    const count = geo.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }

  /* Manual geometry merge (no external BufferGeometryUtils dependency needed).
     Runs once at load time only -- not a per-frame cost. */
  _mergeGeometries(list) {
    if (list.length === 0) return new THREE.BufferGeometry();
    const positions = [], normals = [], colors = [], indices = [];
    let vOffset = 0;
    for (const geo of list) {
      const pos = geo.attributes.position, nor = geo.attributes.normal, col = geo.attributes.color;
      for (let i = 0; i < pos.count; i++) {
        positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        if (nor) normals.push(nor.getX(i), nor.getY(i), nor.getZ(i)); else normals.push(0, 1, 0);
        if (col) colors.push(col.getX(i), col.getY(i), col.getZ(i)); else colors.push(1, 1, 1);
      }
      if (geo.index) { for (let i = 0; i < geo.index.count; i++) indices.push(geo.index.getX(i) + vOffset); }
      else { for (let i = 0; i < pos.count; i++) indices.push(i + vOffset); }
      vOffset += pos.count;
      geo.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    merged.setIndex(indices);
    return merged;
  }

  finalizeMeshes() {
    const structGeo = this._mergeGeometries(this._parts);
    const structMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 });
    this.mainMesh = new THREE.Mesh(structGeo, structMat);
    this.mainMesh.castShadow = true;
    this.mainMesh.receiveShadow = true;
    this.scene.add(this.mainMesh);

    const glowGeo = this._mergeGeometries(this._glowParts);
    this.glowMat = new THREE.MeshStandardMaterial({ color: 0xfff2b0, emissive: 0xffcc66, emissiveIntensity: 0.4, roughness: 0.5 });
    this.glowMesh = new THREE.Mesh(glowGeo, this.glowMat);
    this.scene.add(this.glowMesh);

    this._parts = null; this._glowParts = null; // free temp references
  }

  buildGround() {
    const geo = new THREE.PlaneGeometry(this.citySize, this.citySize);
    geo.rotateX(-Math.PI / 2);
    this._tagColor(geo, 0x2f6b34);
    this._parts.push(geo);
  }

  buildRoads() {
    const half = this.citySize / 2;
    const roadWidth = 10;

    for (let pos = -half; pos <= half; pos += this.blockSize) {
      const roadH = new THREE.PlaneGeometry(this.citySize, roadWidth);
      roadH.rotateX(-Math.PI / 2); roadH.translate(0, this.roadY, pos);
      this._parts.push(this._tagColor(roadH, 0x2a2a2e));

      const lineH = new THREE.PlaneGeometry(this.citySize, 0.3);
      lineH.rotateX(-Math.PI / 2); lineH.translate(0, this.roadY + 0.001, pos);
      this._parts.push(this._tagColor(lineH, 0xdddd66));

      const roadV = new THREE.PlaneGeometry(roadWidth, this.citySize);
      roadV.rotateX(-Math.PI / 2); roadV.translate(pos, this.roadY, 0);
      this._parts.push(this._tagColor(roadV, 0x2a2a2e));

      const lineV = new THREE.PlaneGeometry(0.3, this.citySize);
      lineV.rotateX(-Math.PI / 2); lineV.translate(pos, this.roadY + 0.001, 0);
      this._parts.push(this._tagColor(lineV, 0xdddd66));
    }
  }

  buildBuildings() {
    const half = this.citySize / 2;
    const colors = [0x8899aa, 0x99887a, 0x7a8f99, 0xaa9988, 0x6f7a8c, 0x9c9c9c];
    for (let bx = -half + this.blockSize / 2; bx < half; bx += this.blockSize) {
      for (let bz = -half + this.blockSize / 2; bz < half; bz += this.blockSize) {
        // skip a central block to act as spawn plaza
        if (Math.abs(bx) < this.blockSize && Math.abs(bz) < this.blockSize) continue;
        if (Math.random() < 0.4) continue; // empty lot / park -- more empty blocks = fewer buildings = less lag

        const count = Utils.randInt(1, 2); // fewer buildings per block = lighter world
        for (let i = 0; i < count; i++) {
          const w = Utils.rand(6, 12);
          const d = Utils.rand(6, 12);
          const h = Utils.rand(8, 60);
          const offX = Utils.rand(-8, 8);
          const offZ = Utils.rand(-8, 8);
          const cx = bx + offX, cz = bz + offZ;

          const geo = new THREE.BoxGeometry(w, h, d);
          geo.translate(cx, h / 2, cz);
          this._parts.push(this._tagColor(geo, colors[Utils.randInt(0, colors.length - 1)]));

          // lit "windows" -- capped at a few strips per building regardless of
          // height, merged into the small separate glow mesh (not the main one)
          // so their brightness can still react to the day/night cycle.
          const floorCount = Math.min(4, Math.floor(h / 14));
          for (let f = 1; f <= floorCount; f++) {
            const win = new THREE.BoxGeometry(w * 0.98, h * 0.015, d * 1.001);
            win.translate(cx, (h / (floorCount + 1)) * f, cz);
            this._glowParts.push(this._tagColor(win, 0xfff2b0));
          }

          this.buildings.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
        }
      }
    }
  }

  buildProps() {
    // Street lamps: poles merge into the main structural mesh, bulbs merge
    // into the emissive glow mesh. No individual THREE.PointLight sources at
    // all here -- a whole grid of real lights was the biggest cost in an
    // earlier version of this file.
    const half = this.citySize / 2;
    const lampStep = this.blockSize * 2; // every other intersection, not every one
    for (let x = -half; x <= half; x += lampStep) {
      for (let z = -half; z <= half; z += lampStep) {
        const pole = new THREE.CylinderGeometry(0.15, 0.15, 6, 6);
        pole.translate(x + 6, 3, z + 6);
        this._parts.push(this._tagColor(pole, 0x222222));

        const bulb = new THREE.SphereGeometry(0.25, 6, 6);
        bulb.translate(x + 6, 6, z + 6);
        this._glowParts.push(this._tagColor(bulb, 0xffddaa));
      }
    }

    // A single shared "night" point light follows the player instead of
    // lighting the whole grid, giving a lit-street feel near the camera only.
    this.playerAreaLight = new THREE.PointLight(0xffddaa, 0, 22);
    this.scene.add(this.playerAreaLight);
  }

  setupLighting() {
    this.ambient = new THREE.AmbientLight(0xffffff, 0.4);
    this.scene.add(this.ambient);

    this.sun = new THREE.DirectionalLight(0xffffff, 1.2);
    this.sun.position.set(80, 120, 40);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024); // lighter shadow map -- 2048 was costly for little visual gain
    this.sun.shadow.camera.left = -90;
    this.sun.shadow.camera.right = 90;
    this.sun.shadow.camera.top = 90;
    this.sun.shadow.camera.bottom = -90;
    this.sun.shadow.camera.far = 260;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0x99ccff, 0x334422, 0.5);
    this.scene.add(this.hemi);
  }

  setupSky() {
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 80, 320);
  }

  /* -------- Day / Night cycle: t = 0..1 (0=midnight, 0.5=noon) -------- */
  updateDayNight(t) {
    const sunAngle = t * Math.PI * 2 - Math.PI / 2;
    const radius = 150;
    this.sun.position.set(Math.cos(sunAngle) * radius, Math.max(10, Math.sin(sunAngle) * radius), 40);

    const dayColor = new THREE.Color(0x87ceeb);
    const nightColor = new THREE.Color(0x030614);
    const duskColor = new THREE.Color(0xff9a5a);

    let mix;
    let skyColor = new THREE.Color();
    const brightness = Math.max(0, Math.sin(sunAngle));
    if (brightness > 0.15) {
      skyColor.copy(dayColor);
    } else if (brightness > -0.1) {
      const k = Utils.clamp((brightness + 0.1) / 0.25, 0, 1);
      skyColor.copy(nightColor).lerp(duskColor, k);
    } else {
      skyColor.copy(nightColor);
    }

    if (this.weather !== 'fog') {
      this.scene.background = skyColor;
      this.scene.fog.color = skyColor;
    }
    this.sun.intensity = Utils.clamp(brightness * 1.3, 0.05, 1.3);
    this.ambient.intensity = Utils.clamp(0.15 + brightness * 0.35, 0.08, 0.5);
    this.hemi.intensity = Utils.clamp(0.2 + brightness * 0.4, 0.1, 0.6);
    this.brightness = brightness;

    // Lamp/window glow brighter as it gets dark -- this is one material shared
    // by the whole merged glow mesh, so it's a single property write, not a loop.
    const lampGlow = Utils.clamp(1 - brightness * 1.5, 0.15, 1.4);
    if (this.glowMat) this.glowMat.emissiveIntensity = lampGlow;
    if (this.playerAreaLight) {
      this.playerAreaLight.intensity = brightness < 0.25 ? Utils.clamp((0.25 - brightness) * 3, 0, 0.8) : 0;
    }
  }

  setWeather(type) {
    this.weather = type;
    if (this.rainParticles) { this.scene.remove(this.rainParticles); this.rainParticles = null; }

    if (type === 'rain') {
      const count = 900; // fewer particles -- points are cheap but still add up on low-end GPUs
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = Utils.rand(-100, 100);
        positions[i * 3 + 1] = Utils.rand(0, 100);
        positions[i * 3 + 2] = Utils.rand(-100, 100);
      }
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({ color: 0xaaccff, size: 0.15, transparent: true, opacity: 0.6 });
      this.rainParticles = new THREE.Points(geo, mat);
      this.scene.add(this.rainParticles);
      this.scene.fog.near = 40; this.scene.fog.far = 200;
    } else if (type === 'fog') {
      this.scene.fog.color = new THREE.Color(0xaaaaaa);
      this.scene.background = new THREE.Color(0xaaaaaa);
      this.scene.fog.near = 8; this.scene.fog.far = 90;
    } else {
      this.scene.fog.near = this.baseFogNear || 45;
      this.scene.fog.far = this.baseFogFar || 160;
    }
  }

  updateRain(dt) {
    if (!this.rainParticles) return;
    const pos = this.rainParticles.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * 60;
      if (y < 0) y = 100;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
  }

  /* AABB check against all buildings; returns true if point collides */
  collidesBuilding(x, z, margin = 0.6) {
    for (const b of this.buildings) {
      if (x > b.minX - margin && x < b.maxX + margin && z > b.minZ - margin && z < b.maxZ + margin) return true;
    }
    return false;
  }
}

/* ============================== WEAPON SYSTEM ============================== */
class WeaponSystem {
  constructor(game) {
    this.game = game;
    this.weapons = [
      { name: 'Fists', damage: 8, ammo: Infinity, auto: false, range: 2.2, melee: true },
      { name: 'Pistol', damage: 22, ammo: 40, auto: false, range: 60, fireRate: 0.28 },
      { name: 'SMG', damage: 14, ammo: 150, auto: true, range: 55, fireRate: 0.09 }
    ];
    this.currentIndex = 0;
    this.cooldown = 0;
  }

  get current() { return this.weapons[this.currentIndex]; }

  switchWeapon(index) { this.currentIndex = Utils.clamp(index, 0, this.weapons.length - 1); }

  update(dt, wantsShoot, originPos, originDir) {
    this.cooldown -= dt;
    if (!wantsShoot) return;
    const w = this.current;
    if (w.melee) {
      if (this.cooldown > 0) return;
      this.cooldown = 0.5;
      this.game.performMeleeHit(originPos, originDir, w.damage);
      this.game.audio.hit();
      return;
    }
    if (w.ammo <= 0) return;
    if (this.cooldown > 0) return;
    this.cooldown = w.fireRate;
    w.ammo--;
    this.game.audio.gunshot();
    this.game.performShot(originPos, originDir, w.range, w.damage);
    this.game.flashMuzzle();
  }
}

/* ============================== VEHICLE ==================================== */
class Vehicle {
  constructor(scene, world, type = 'sedan', color = 0xcc2222) {
    this.scene = scene;
    this.world = world;
    this.type = type;
    this.speed = 0;
    this.maxSpeed = type === 'police' ? 32 : 26;
    this.accel = 14;
    this.turnSpeed = 2.4;
    this.heading = 0;
    this.driver = null; // Player or NPC reference
    this.id = Utils.uid();
    this.buildMesh(color);
  }

  buildMesh(color) {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.35 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2, 0.8, 4.2), bodyMat);
    body.position.y = 0.6; body.castShadow = true; body.receiveShadow = true;
    group.add(body);

    const cabinMat = new THREE.MeshStandardMaterial({ color: 0x88ccff, metalness: 0.2, roughness: 0.1, transparent: true, opacity: 0.7 });
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.6, 2.2), cabinMat);
    cabin.position.set(0, 1.15, -0.2); cabin.castShadow = true;
    group.add(cabin);

    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
    const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.35, 12);
    this.wheels = [];
    [[-1, 0.35, 1.4], [1, 0.35, 1.4], [-1, 0.35, -1.4], [1, 0.35, -1.4]].forEach(([x, y, z]) => {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, y, z);
      wheel.castShadow = true;
      group.add(wheel);
      this.wheels.push(wheel);
    });

    if (this.type === 'police') {
      const barMat1 = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 1 });
      const barMat2 = new THREE.MeshStandardMaterial({ color: 0x0033ff, emissive: 0x0033ff, emissiveIntensity: 1 });
      const bar1 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.3), barMat1);
      bar1.position.set(-0.3, 1.55, 0.5);
      const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.3), barMat2);
      bar2.position.set(0.3, 1.55, 0.5);
      group.add(bar1); group.add(bar2);
      this.sirenLights = [bar1, bar2];
      this.sirenLight = new THREE.PointLight(0xff0000, 0, 15);
      group.add(this.sirenLight);
    }

    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffee, emissive: 0xffffcc, emissiveIntensity: 0.8 });
    [[-0.6, 0.6, 2.1], [0.6, 0.6, 2.1]].forEach(([x, y, z]) => {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 0.05), headMat);
      l.position.set(x, y, z);
      group.add(l);
    });

    this.group = group;
    this.scene.add(group);
  }

  get position() { return this.group.position; }

  setSpawn(x, z, heading = 0) {
    this.group.position.set(x, 0, z);
    this.heading = heading;
    this.group.rotation.y = heading;
  }

  update(dt, input, isPlayerDriven) {
    let accelInput = 0, steerInput = 0, brakeInput = false;
    if (isPlayerDriven) {
      accelInput = input.accelerate ? 1 : (input.brake ? -1 : 0);
      steerInput = -input.moveX; // desktop moveX also used for steering when driving
      brakeInput = input.handbrake;
    }

    if (accelInput !== 0) {
      this.speed += accelInput * this.accel * dt;
    } else {
      // natural deceleration
      this.speed *= (1 - Math.min(1, dt * 1.2));
    }
    if (brakeInput) this.speed *= (1 - Math.min(1, dt * 6));

    this.speed = Utils.clamp(this.speed, -this.maxSpeed * 0.5, this.maxSpeed);

    if (Math.abs(this.speed) > 0.05) {
      this.heading += steerInput * this.turnSpeed * dt * Utils.clamp(Math.abs(this.speed) / 8, 0.2, 1) * Math.sign(this.speed || 1);
    }

    const nx = this.group.position.x + Math.sin(this.heading) * this.speed * dt;
    const nz = this.group.position.z + Math.cos(this.heading) * this.speed * dt;

    if (!this.world.collidesBuilding(nx, nz, 1.2)) {
      this.group.position.x = nx;
      this.group.position.z = nz;
    } else {
      this.speed *= -0.2; // bounce back slightly on collision
    }

    this.group.rotation.y = this.heading;

    // wheel spin visual
    this.wheels.forEach(w => { w.rotation.x -= this.speed * dt * 2; });

    if (this.sirenLights) {
      const t = performance.now() / 150;
      const on = Math.floor(t) % 2 === 0;
      this.sirenLights[0].material.emissiveIntensity = on ? 1.5 : 0.1;
      this.sirenLights[1].material.emissiveIntensity = on ? 0.1 : 1.5;
      if (this.sirenLight) this.sirenLight.intensity = this.sirenOn ? 2 : 0;
    }
  }

  setSirenOn(on) { this.sirenOn = on; }
}

/* ============================== CHARACTER (shared by Player & NPC) ========= */
class Character {
  constructor(scene, color = 0x3355ff) {
    this.scene = scene;
    this.buildMesh(color);
    this.velocityY = 0;
    this.onGround = true;
    this.health = 100;
    this.alive = true;
  }

  buildMesh(color) {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 1.0, 10), bodyMat);
    torso.position.y = 1.1; torso.castShadow = true;
    group.add(torso);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffd9b3, roughness: 0.8 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), headMat);
    head.position.y = 1.75; head.castShadow = true;
    group.add(head);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x222233 });
    this.legs = [];
    [[-0.15, 0.35, 0], [0.15, 0.35, 0]].forEach(([x, y, z]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.7, 8), legMat);
      leg.position.set(x, y, z); leg.castShadow = true;
      group.add(leg); this.legs.push(leg);
    });
    const armMat = new THREE.MeshStandardMaterial({ color });
    this.arms = [];
    [[-0.42, 1.15, 0], [0.42, 1.15, 0]].forEach(([x, y, z]) => {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.7, 8), armMat);
      arm.position.set(x, y, z); arm.castShadow = true;
      group.add(arm); this.arms.push(arm);
    });
    this.group = group;
    this.scene.add(group);
  }

  get position() { return this.group.position; }
  get forward() {
    return new THREE.Vector3(Math.sin(this.group.rotation.y), 0, Math.cos(this.group.rotation.y));
  }

  animateWalk(t, speedFactor) {
    const swing = Math.sin(t * 8) * 0.5 * speedFactor;
    this.legs[0].rotation.x = swing;
    this.legs[1].rotation.x = -swing;
    this.arms[0].rotation.x = -swing;
    this.arms[1].rotation.x = swing;
  }

  takeDamage(amount) {
    if (!this.alive) return;
    this.health = Utils.clamp(this.health - amount, 0, 100);
    if (this.health <= 0) this.die();
  }

  die() {
    this.alive = false;
    this.group.rotation.z = Math.PI / 2;
    this.group.position.y = 0.3;
  }

  setVisible(v) { this.group.visible = v; }
}

/* ============================== PLAYER ====================================== */
class Player extends Character {
  constructor(scene, world) {
    super(scene, 0x2266ee);
    this.world = world;
    this.walkSpeed = 4.2;
    this.runSpeed = 8.5;
    this.jumpForce = 7.5;
    this.money = 500;
    this.armor = 0;
    this.wanted = 0;
    this.inVehicle = null;
    this.animTime = 0;
    this.weapons = new WeaponSystem({
      audio: null, performMeleeHit: () => {}, performShot: () => {}, flashMuzzle: () => {}
    }); // reassigned properly by Game
    this.respawnPoint = new THREE.Vector3(0, 0, 0);
  }

  update(dt, input, cameraYaw) {
    if (this.inVehicle) { this.setVisible(false); return; }
    this.setVisible(true);

    const speed = input.run ? this.runSpeed : this.walkSpeed;
    const moving = Math.abs(input.moveX) > 0.05 || Math.abs(input.moveY) > 0.05;

    if (moving) {
      // Movement relative to camera yaw (third-person standard)
      const moveAngle = Math.atan2(input.moveX, -input.moveY) + cameraYaw;
      const targetRot = moveAngle;
      this.group.rotation.y = Utils.angleLerp(this.group.rotation.y, targetRot, 12 * dt);

      const mag = Math.min(1, Math.hypot(input.moveX, input.moveY));
      const nx = this.group.position.x + Math.sin(moveAngle) * speed * mag * dt;
      const nz = this.group.position.z + Math.cos(moveAngle) * speed * mag * dt;

      if (!this.world.collidesBuilding(nx, this.group.position.z, 0.5)) this.group.position.x = nx;
      if (!this.world.collidesBuilding(this.group.position.x, nz, 0.5)) this.group.position.z = nz;

      this.animTime += dt * (input.run ? 1.6 : 1);
      this.animateWalk(this.animTime, input.run ? 1.3 : 0.8);
    } else {
      this.legs.forEach(l => l.rotation.x = Utils.lerp(l.rotation.x, 0, 10 * dt));
      this.arms.forEach(a => a.rotation.x = Utils.lerp(a.rotation.x, 0, 10 * dt));
    }

    // Jump / gravity
    if (input.jump && this.onGround) {
      this.velocityY = this.jumpForce;
      this.onGround = false;
    }
    this.velocityY -= 20 * dt;
    this.group.position.y += this.velocityY * dt;
    if (this.group.position.y <= 0) {
      this.group.position.y = 0;
      if (!this.onGround) this.onGround = true;
      this.velocityY = 0;
    }

    // clamp inside world bounds
    const half = this.world.citySize / 2 - 2;
    this.group.position.x = Utils.clamp(this.group.position.x, -half, half);
    this.group.position.z = Utils.clamp(this.group.position.z, -half, half);
  }

  addMoney(amount) { this.money = Math.max(0, this.money + amount); }
  addArmor(amount) { this.armor = Utils.clamp(this.armor + amount, 0, 100); }

  takeDamage(amount) {
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, amount * 0.6);
      this.armor -= absorbed;
      amount -= absorbed;
    }
    super.takeDamage(amount);
  }

  respawn() {
    this.health = 100; this.armor = 0; this.alive = true;
    this.group.rotation.z = 0;
    this.group.position.copy(this.respawnPoint);
  }
}

/* ============================== NPC (pedestrians & police) ================== */
class NPC extends Character {
  constructor(scene, world, isPolice = false) {
    super(scene, isPolice ? 0x1a1a55 : new THREE.Color(Utils.rand(0.3, 0.9), Utils.rand(0.3, 0.9), Utils.rand(0.3, 0.9)).getHex());
    this.world = world;
    this.isPolice = isPolice;
    this.speed = isPolice ? 5.5 : Utils.rand(1.2, 2.2);
    this.target = new THREE.Vector3();
    this.pickNewTarget();
    this.animTime = Math.random() * 10;
    this.chaseTarget = null; // player reference when chasing
  }

  pickNewTarget() {
    const half = this.world.citySize / 2 - 10;
    this.target.set(Utils.rand(-half, half), 0, Utils.rand(-half, half));
  }

  update(dt, player) {
    if (!this.alive) return;

    if (this.isPolice && this.chaseTarget) {
      this.target.copy(this.chaseTarget.position);
    }

    const dx = this.target.x - this.group.position.x;
    const dz = this.target.z - this.group.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 1.5 && !this.chaseTarget) {
      this.pickNewTarget();
    } else if (dist > 0.3) {
      const angle = Math.atan2(dx, dz);
      this.group.rotation.y = Utils.angleLerp(this.group.rotation.y, angle, 6 * dt);
      const nx = this.group.position.x + Math.sin(angle) * this.speed * dt;
      const nz = this.group.position.z + Math.cos(angle) * this.speed * dt;
      if (!this.world.collidesBuilding(nx, nz, 0.5)) {
        this.group.position.x = nx; this.group.position.z = nz;
      } else {
        this.pickNewTarget();
      }
      this.animTime += dt * 1.2;
      this.animateWalk(this.animTime, 0.8);

      if (this.isPolice && this.chaseTarget && dist < 2) {
        player && player.takeDamage(6 * dt * 10 === 0 ? 0 : 4 * dt);
      }
    }
  }
}

/* ============================== POLICE / WANTED SYSTEM ===================== */
class PoliceSystem {
  constructor(game) {
    this.game = game;
    this.wanted = 0; // 0..5 stars
    this.decayTimer = 0;
    this.spawnedVehicles = [];
    this.maxStars = 5;
  }

  addHeat(amount) {
    this.wanted = Utils.clamp(this.wanted + amount, 0, this.maxStars);
    this.decayTimer = 6; // seconds before it can start decaying
    this.updateUI();
    this.game.evaluatePoliceSpawn();
  }

  update(dt) {
    if (this.decayTimer > 0) { this.decayTimer -= dt; return; }
    if (this.wanted > 0) {
      this.wanted = Utils.clamp(this.wanted - dt * 0.08, 0, this.maxStars);
      this.updateUI();
    }
  }

  updateUI() {
    const full = Math.round(this.wanted);
    document.getElementById('wanted-stars').textContent = '★'.repeat(full) + '☆'.repeat(this.maxStars - full);
  }
}

/* ============================== MISSION MANAGER ============================= */
class MissionManager {
  constructor(game) {
    this.game = game;
    this.missions = [
      { id: 'm1', title: 'Welcome to the City', desc: 'Get in any car and drive 100m.', reward: 150, type: 'drive', progress: 0, target: 100, done: false },
      { id: 'm2', title: 'Delivery Run', desc: 'Drive to the marked delivery point.', reward: 300, type: 'reach', target: null, done: false },
      { id: 'm3', title: 'Clean the Streets', desc: 'Take down 3 hostiles.', reward: 400, type: 'kills', progress: 0, target: 3, done: false },
      { id: 'm4', title: 'Ghost Protocol', desc: 'Lose the police while wanted.', reward: 250, type: 'evade', done: false }
    ];
    this.activeIndex = 0;
    this.deliveryMarker = null;
  }

  get active() { return this.missions[this.activeIndex]; }

  start() {
    this.setupDeliveryMarker();
    this.showActive();
  }

  setupDeliveryMarker() {
    const half = this.game.world.citySize / 2 - 15;
    const pos = new THREE.Vector3(Utils.rand(-half, half), 0.1, Utils.rand(-half, half));
    const geo = new THREE.CylinderGeometry(1.2, 1.2, 3, 16, 1, true);
    const mat = new THREE.MeshBasicMaterial({ color: 0x00ff88, transparent: true, opacity: 0.4, side: THREE.DoubleSide });
    const marker = new THREE.Mesh(geo, mat);
    marker.position.copy(pos); marker.position.y = 1.5;
    this.game.scene.add(marker);
    this.deliveryMarker = marker;
    this.missions[1].target = pos;
  }

  showActive() {
    const hud = document.getElementById('mission-hud');
    if (!this.active || this.active.done) { hud.classList.add('hidden'); return; }
    hud.classList.remove('hidden');
    document.getElementById('mission-title').textContent = this.active.title;
    document.getElementById('mission-desc').textContent = this.active.desc;
  }

  completeActive() {
    if (!this.active || this.active.done) return;
    this.active.done = true;
    this.game.player.addMoney(this.active.reward);
    this.game.ui.notify(`Mission complete: +$${this.active.reward}`);
    this.game.audio.pickupMoney();
    if (this.deliveryMarker) { this.game.scene.remove(this.deliveryMarker); this.deliveryMarker = null; }
    this.activeIndex = Math.min(this.activeIndex + 1, this.missions.length - 1);
    if (this.missions[this.activeIndex].id === this.active.id) {
      document.getElementById('mission-hud').classList.add('hidden');
    } else {
      this.showActive();
    }
  }

  update(dt, distanceDrivenDelta) {
    if (!this.active || this.active.done) return;
    if (this.active.type === 'drive') {
      this.active.progress += distanceDrivenDelta;
      if (this.active.progress >= this.active.target) this.completeActive();
    } else if (this.active.type === 'reach' && this.active.target) {
      const d = Utils.dist2D(this.game.player.position, this.active.target);
      if (d < 4) this.completeActive();
    } else if (this.active.type === 'kills') {
      if (this.active.progress >= this.active.target) this.completeActive();
    } else if (this.active.type === 'evade') {
      if (this.game.police.wanted === 0 && this._wasWanted) this.completeActive();
      this._wasWanted = this.game.police.wanted > 0 || this._wasWanted;
    }
    if (this.deliveryMarker) this.deliveryMarker.rotation.y += dt;
  }

  registerKill() {
    const m = this.missions.find(x => x.type === 'kills');
    if (m && !m.done) { m.progress++; if (m === this.active) this.showActive(); }
  }
}

/* ============================== MINIMAP ===================================== */
class MiniMap {
  constructor(game) {
    this.game = game;
    this.canvas = document.getElementById('minimap');
    this.ctx = this.canvas.getContext('2d');
    this.scale = 0.9; // pixels per world unit
    this.range = 90; // world units shown radius
  }

  draw() {
    const { ctx, canvas } = this;
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath(); ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#1c3d1f'; ctx.fillRect(0, 0, w, h);

    const player = this.game.player;
    const px = player.position.x, pz = player.position.z;
    const scale = w / (this.range * 2);

    // rotate map so player heading points up
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-player.group.rotation.y);
    ctx.translate(-w / 2, -h / 2);

    // roads
    ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 2;
    const block = this.game.world.blockSize;
    for (let gx = -400; gx <= 400; gx += block) {
      const sx = w / 2 + (gx - px) * scale;
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke();
    }
    for (let gz = -400; gz <= 400; gz += block) {
      const sz = h / 2 + (gz - pz) * scale;
      ctx.beginPath(); ctx.moveTo(0, sz); ctx.lineTo(w, sz); ctx.stroke();
    }

    // buildings
    ctx.fillStyle = 'rgba(150,150,170,0.5)';
    this.game.world.buildings.forEach(b => {
      const sx = w / 2 + (b.minX - px) * scale;
      const sz = h / 2 + (b.minZ - pz) * scale;
      ctx.fillRect(sx, sz, (b.maxX - b.minX) * scale, (b.maxZ - b.minZ) * scale);
    });

    // NPCs
    ctx.fillStyle = '#ffff66';
    this.game.npcs.forEach(n => {
      if (!n.alive) return;
      const sx = w / 2 + (n.position.x - px) * scale;
      const sz = h / 2 + (n.position.z - pz) * scale;
      ctx.beginPath(); ctx.arc(sx, sz, 3, 0, Math.PI * 2); ctx.fill();
    });

    // police blips
    ctx.fillStyle = '#3399ff';
    this.game.policeVehicles.forEach(v => {
      const sx = w / 2 + (v.position.x - px) * scale;
      const sz = h / 2 + (v.position.z - pz) * scale;
      ctx.beginPath(); ctx.arc(sx, sz, 4, 0, Math.PI * 2); ctx.fill();
    });

    // mission marker
    if (this.game.missions.deliveryMarker) {
      const mpos = this.game.missions.deliveryMarker.position;
      const sx = w / 2 + (mpos.x - px) * scale;
      const sz = h / 2 + (mpos.z - pz) * scale;
      ctx.fillStyle = '#00ff88';
      ctx.beginPath(); ctx.moveTo(sx, sz - 6); ctx.lineTo(sx - 5, sz + 4); ctx.lineTo(sx + 5, sz + 4); ctx.fill();
    }

    // remote players (multiplayer)
    ctx.fillStyle = '#ff66ff';
    Object.values(this.game.multiplayer.remotePlayers).forEach(rp => {
      if (!rp.mesh) return;
      const sx = w / 2 + (rp.mesh.position.x - px) * scale;
      const sz = h / 2 + (rp.mesh.position.z - pz) * scale;
      ctx.beginPath(); ctx.arc(sx, sz, 3, 0, Math.PI * 2); ctx.fill();
    });

    ctx.restore();

    // player arrow (always centered, pointing up)
    ctx.fillStyle = '#ffcc00';
    ctx.beginPath();
    ctx.moveTo(w / 2, h / 2 - 7);
    ctx.lineTo(w / 2 - 5, h / 2 + 6);
    ctx.lineTo(w / 2 + 5, h / 2 + 6);
    ctx.closePath(); ctx.fill();
  }
}

/* ============================== UI MANAGER =================================== */
class UIManager {
  constructor(game) {
    this.game = game;
    this.notifQueue = [];
  }

  notify(text) {
    const area = document.getElementById('notification-area');
    const el = document.createElement('div');
    el.className = 'notification';
    el.textContent = text;
    area.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  updateHUD() {
    const p = this.game.player;
    document.getElementById('health-bar').style.width = `${p.health}%`;
    document.getElementById('armor-bar').style.width = `${p.armor}%`;
    document.getElementById('money-value').textContent = p.money.toLocaleString();
    const w = p.weapons.current;
    document.getElementById('weapon-name').textContent = w.name;
    document.getElementById('weapon-ammo').textContent = w.ammo === Infinity ? '' : `${w.ammo} rounds`;
    document.getElementById('crosshair').classList.toggle('hidden', !!p.inVehicle && w.melee);
  }

  updateFPS(fps) {
    document.getElementById('fps-counter').textContent = `${Math.round(fps)} FPS`;
  }

  showInteractPrompt(show, text) {
    const el = document.getElementById('interact-prompt');
    if (show) { el.textContent = text; el.classList.remove('hidden'); }
    else el.classList.add('hidden');
  }
}

/* ============================== MULTIPLAYER MANAGER ========================== */
/* Talks to the bundled Node.js + Socket.IO server (see /server). Entirely
   optional -- the game runs fully offline if the player never connects. */
class MultiplayerManager {
  constructor(game) {
    this.game = game;
    this.socket = null;
    this.connected = false;
    this.remotePlayers = {}; // id -> { mesh, nameSprite, name, targetPos, targetRot }
    this.remoteVehicles = {};
    this.myName = 'Player';
    this.roomId = 'room-1';
  }

  connect(url, name, room) {
    if (typeof io === 'undefined') {
      this.game.ui.notify('Socket.IO client failed to load (offline / no CDN access).');
      return;
    }
    this.myName = name || 'Player';
    this.roomId = room || 'room-1';
    document.getElementById('mp-status').textContent = 'Connecting…';

    try {
      this.socket = io(url, { transports: ['websocket', 'polling'], reconnectionAttempts: 3, timeout: 5000 });
    } catch (e) {
      document.getElementById('mp-status').textContent = 'Failed to connect: ' + e.message;
      return;
    }

    this.socket.on('connect', () => {
      this.connected = true;
      document.getElementById('mp-status').textContent = 'Connected as ' + this.myName;
      this.socket.emit('join_room', { room: this.roomId, name: this.myName });
      document.getElementById('online-count').classList.remove('hidden');
      document.getElementById('chat-box').classList.remove('hidden');
      this.game.ui.notify('Connected to multiplayer server.');
    });

    this.socket.on('connect_error', (err) => {
      document.getElementById('mp-status').textContent = 'Connection failed — is the server running?';
    });

    this.socket.on('disconnect', () => {
      this.connected = false;
      this.game.ui.notify('Disconnected from server.');
      document.getElementById('online-count').classList.add('hidden');
    });

    this.socket.on('room_state', (data) => {
      document.getElementById('online-count-value').textContent = data.count;
    });

    this.socket.on('player_joined', (data) => {
      this.game.ui.notify(`${data.name} joined.`);
    });

    this.socket.on('player_left', (data) => {
      this.removeRemotePlayer(data.id);
      this.game.ui.notify(`${data.name || 'A player'} left.`);
    });

    this.socket.on('player_update', (data) => this.applyRemoteUpdate(data));

    this.socket.on('vehicle_update', (data) => this.applyRemoteVehicle(data));

    this.socket.on('chat_message', (data) => this.appendChat(data.name, data.text));
  }

  ensureRemotePlayer(id, name) {
    if (this.remotePlayers[id]) return this.remotePlayers[id];
    const npc = new NPC(this.game.scene, this.game.world, false);
    npc.speed = 0; // controlled remotely, not by local AI
    npc.pickNewTarget = () => {}; // disable local wandering
    const entry = { mesh: npc.group, npc, name, targetPos: new THREE.Vector3(), targetRot: 0 };
    this.remotePlayers[id] = entry;
    return entry;
  }

  removeRemotePlayer(id) {
    const rp = this.remotePlayers[id];
    if (rp) { this.game.scene.remove(rp.mesh); delete this.remotePlayers[id]; }
  }

  applyRemoteUpdate(data) {
    const rp = this.ensureRemotePlayer(data.id, data.name);
    rp.targetPos.set(data.x, data.y, data.z);
    rp.targetRot = data.ry;
  }

  applyRemoteVehicle(data) {
    // Lightweight visual-only remote vehicle sync (no local physics)
    if (!this.remoteVehicles[data.id]) {
      const v = new Vehicle(this.game.scene, this.game.world, 'sedan', 0x33cc99);
      this.remoteVehicles[data.id] = v;
    }
    const v = this.remoteVehicles[data.id];
    v.group.position.set(data.x, data.y, data.z);
    v.group.rotation.y = data.ry;
  }

  sendPlayerUpdate() {
    if (!this.connected) return;
    const p = this.game.player;
    this.socket.emit('player_update', {
      x: p.position.x, y: p.position.y, z: p.position.z, ry: p.group.rotation.y, name: this.myName
    });
  }

  sendVehicleUpdate(vehicle) {
    if (!this.connected) return;
    this.socket.emit('vehicle_update', {
      id: vehicle.id, x: vehicle.position.x, y: vehicle.position.y, z: vehicle.position.z, ry: vehicle.heading
    });
  }

  sendChat(text) {
    if (!this.connected || !text.trim()) return;
    this.socket.emit('chat_message', { name: this.myName, text: text.slice(0, 120) });
    this.appendChat('You', text);
  }

  appendChat(name, text) {
    const box = document.getElementById('chat-messages');
    const div = document.createElement('div');
    div.innerHTML = `<b>${this.escapeHTML(name)}:</b> ${this.escapeHTML(text)}`;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
    while (box.children.length > 40) box.removeChild(box.firstChild);
  }

  escapeHTML(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

  update(dt) {
    // smooth-interpolate remote players toward their last known network position
    Object.values(this.remotePlayers).forEach(rp => {
      rp.mesh.position.lerp(rp.targetPos, Math.min(1, dt * 8));
      rp.mesh.rotation.y = Utils.angleLerp(rp.mesh.rotation.y, rp.targetRot, dt * 8);
    });
  }
}

/* ============================== MAIN GAME ORCHESTRATOR ======================= */
class Game {
  constructor() {
    this.state = 'loading'; // loading -> menu -> playing -> paused
    this.clock = new THREE.Clock();
    this.dayTime = 0.3; // 0..1
    this.dayLength = 240; // seconds per full day/night cycle
    this.distanceDriven = 0;
    this.lastVehiclePos = null;
    this.npcs = [];
    this.policeVehicles = [];
    this.allVehicles = [];
    this.frameCount = 0;
    this.fpsAccum = 0;
    this.fpsTimer = 0;
    this.currentFps = 60;
  }

  async init() {
    this.setupRenderer();
    this.world = new World(this.scene);
    this.audio = new AudioManager();
    this.input = new InputManager(this);
    this.ui = new UIManager(this);
    this.police = new PoliceSystem(this);
    this.missions = new MissionManager(this);
    this.minimap = new MiniMap(this);
    this.multiplayer = new MultiplayerManager(this);

    await this.simulateLoading();

    this.world.build();
    this.applyQualityPreset('low');
    this.player = new Player(this.scene, this.world);
    this.player.weapons.game = this; // link back reference used by WeaponSystem callbacks
    this.player.weapons = new WeaponSystem(this);
    this.player.respawnPoint.set(0, 0, 0);

    this.spawnNPCs(6);
    this.spawnCivilianVehicles(4);

    this.audio.init();
    this.input.init();
    this.missions.start();

    this.bindMenuEvents();
    this.showScreen('main-menu');

    window.addEventListener('resize', () => this.onResize());
    this.animate();
  }

  /* ---------------- Renderer / Scene ---------------- */
  setupRenderer() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 500);
    this.cameraYaw = 0;
    this.cameraPitch = 0.35;
    this.cameraDistance = 7;

    const canvas = document.getElementById('game-canvas');
    // antialias off + a low starting pixel ratio by default -- both are cheap
    // wins on lower-end phones/laptops; "Medium"/"High" in Settings raise them.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = false; // off by default -- biggest single FPS win; toggle in Settings
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace || THREE.sRGBEncoding;
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  /* One toggle that bundles every heavy setting together, so picking "Low"
     actually feels light instead of just changing pixel density. */
  applyQualityPreset(level) {
    const presets = {
      low: { dpr: 1, shadows: false, fogNear: 35, fogFar: 120 },
      medium: { dpr: Math.min(1.5, window.devicePixelRatio), shadows: true, fogNear: 60, fogFar: 240 },
      high: { dpr: Math.min(2, window.devicePixelRatio), shadows: true, fogNear: 80, fogFar: 320 }
    };
    const p = presets[level] || presets.low;
    this.renderer.setPixelRatio(p.dpr);
    this.renderer.shadowMap.enabled = p.shadows;
    document.getElementById('opt-shadows').checked = p.shadows;
    if (this.world && this.world.scene.fog && this.world.weather !== 'fog') {
      this.world.scene.fog.near = p.fogNear;
      this.world.scene.fog.far = p.fogFar;
      this.world.baseFogNear = p.fogNear;
      this.world.baseFogFar = p.fogFar;
    }
  }

  async simulateLoading() {
    const bar = document.getElementById('loading-bar');
    const text = document.getElementById('loading-text');
    const tips = [
      'Tip: Press E to enter a nearby vehicle.',
      'Tip: Running drains your stamina bar faster than walking.',
      'Tip: Police response scales with your wanted level.',
      'Tip: On mobile, use the joysticks and on-screen buttons.',
      'Tip: Save your progress any time from the pause menu.'
    ];
    document.getElementById('loading-tip').textContent = tips[Utils.randInt(0, tips.length - 1)];
    for (let p = 0; p <= 100; p += Utils.randInt(4, 12)) {
      bar.style.width = Math.min(p, 100) + '%';
      text.textContent = `Loading assets… ${Math.min(p, 100)}%`;
      await new Promise(r => setTimeout(r, 60));
    }
    document.getElementById('loading-screen').classList.add('hidden');
  }

  /* ---------------- Spawning ---------------- */
  spawnNPCs(count) {
    for (let i = 0; i < count; i++) {
      const npc = new NPC(this.scene, this.world, false);
      const half = this.world.citySize / 2 - 10;
      npc.group.position.set(Utils.rand(-half, half), 0, Utils.rand(-half, half));
      this.npcs.push(npc);
    }
  }

  spawnCivilianVehicles(count) {
    const colors = [0xcc2222, 0x2244cc, 0xdddddd, 0x22aa44, 0x996622];
    for (let i = 0; i < count; i++) {
      const v = new Vehicle(this.scene, this.world, 'sedan', colors[i % colors.length]);
      const half = this.world.citySize / 2 - 10;
      v.setSpawn(Utils.rand(-half, half), Utils.rand(-half, half), Utils.rand(0, Math.PI * 2));
      this.allVehicles.push(v);
    }
  }

  spawnPoliceVehicle() {
    const v = new Vehicle(this.scene, this.world, 'police', 0x111133);
    const p = this.player.position;
    const angle = Utils.rand(0, Math.PI * 2);
    v.setSpawn(p.x + Math.cos(angle) * 40, p.z + Math.sin(angle) * 40, angle);
    v.setSirenOn(true);
    const npc = new NPC(this.scene, this.world, true);
    npc.setVisible(false); // driver rides inside; only vehicle mesh shown
    npc.chaseTarget = this.player;
    npc._drivingVehicle = v;
    v.driver = npc;
    this.policeVehicles.push(v);
    this.npcs.push(npc);
  }

  evaluatePoliceSpawn() {
    const desired = Math.floor(this.police.wanted);
    while (this.policeVehicles.length < desired) this.spawnPoliceVehicle();
  }

  /* ---------------- Combat ---------------- */
  performShot(originPos, dir, range, damage) {
    const raycaster = new THREE.Raycaster(originPos, dir, 0.1, range);
    const targets = [];
    this.npcs.forEach(n => { if (n.alive) targets.push({ obj: n.group, ref: n }); });
    const meshes = targets.map(t => t.obj);
    const hits = raycaster.intersectObjects(meshes, true);
    if (hits.length > 0) {
      const hitMesh = hits[0].object;
      const found = targets.find(t => t.obj === hitMesh || t.obj.children.includes(hitMesh));
      if (found) {
        found.ref.takeDamage(damage);
        if (!found.ref.alive) {
          this.missions.registerKill();
          this.player.addMoney(20);
          this.police.addHeat(found.ref.isPolice ? 1.5 : 0.6);
          this.ui.notify(found.ref.isPolice ? 'Officer down! Wanted level increased.' : 'Hostile down. +$20');
        } else if (found.ref.isPolice) {
          this.police.addHeat(0.3);
        } else {
          this.police.addHeat(0.4);
        }
      }
    }
  }

  performMeleeHit(originPos, dir, damage) {
    for (const n of this.npcs) {
      if (!n.alive) continue;
      const d = Utils.dist2D(originPos, n.position);
      if (d < 2.2) {
        n.takeDamage(damage);
        this.police.addHeat(0.3);
        if (!n.alive) { this.missions.registerKill(); this.player.addMoney(15); }
      }
    }
  }

  flashMuzzle() {
    if (!this._muzzleLight) {
      this._muzzleLight = new THREE.PointLight(0xffddaa, 0, 8);
      this.scene.add(this._muzzleLight);
    }
    this._muzzleLight.position.copy(this.player.position).add(new THREE.Vector3(0, 1.4, 0));
    this._muzzleLight.intensity = 3;
    setTimeout(() => { if (this._muzzleLight) this._muzzleLight.intensity = 0; }, 60);
  }

  /* ---------------- Vehicle enter/exit ---------------- */
  nearestVehicle(maxDist = 3.5) {
    let best = null, bestDist = maxDist;
    for (const v of [...this.allVehicles, ...this.policeVehicles]) {
      if (v.driver && v.driver !== this.player) continue;
      const d = Utils.dist2D(this.player.position, v.position);
      if (d < bestDist) { best = v; bestDist = d; }
    }
    return best;
  }

  tryEnterExitVehicle() {
    if (this.player.inVehicle) {
      const v = this.player.inVehicle;
      this.player.group.position.set(v.position.x + 2, 0, v.position.z);
      v.driver = null;
      this.player.inVehicle = null;
      this.audio.uiClick();
    } else {
      const v = this.nearestVehicle();
      if (v) {
        v.driver = this.player;
        this.player.inVehicle = v;
        this.lastVehiclePos = v.position.clone();
        this.audio.uiClick();
      }
    }
  }

  /* ---------------- Camera ---------------- */
  updateCamera(dt) {
    const input = this.input.state;
    this.cameraYaw -= input.lookX * 0.0025 * (this.input.isMobile ? 40 : 1);
    this.cameraPitch = Utils.clamp(this.cameraPitch - input.lookY * 0.0025 * (this.input.isMobile ? 40 : 1), 0.08, 0.9);
    this.input.resetLookDelta();

    const focus = this.player.inVehicle ? this.player.inVehicle.position : this.player.position;
    const focusHeight = this.player.inVehicle ? 1.2 : 1.4;

    const dist = this.cameraDistance;
    const camX = focus.x - Math.sin(this.cameraYaw) * dist * Math.cos(this.cameraPitch);
    const camZ = focus.z - Math.cos(this.cameraYaw) * dist * Math.cos(this.cameraPitch);
    const camY = focus.y + focusHeight + dist * this.cameraPitch;

    const desired = new THREE.Vector3(camX, camY, camZ);
    this.camera.position.lerp(desired, Math.min(1, dt * 6));
    this.camera.lookAt(focus.x, focus.y + focusHeight, focus.z);
  }

  /* ---------------- Main loop ---------------- */
  animate() {
    requestAnimationFrame(() => this.animate());
    const dt = Math.min(this.clock.getDelta(), 0.05);

    this.updateFps(dt);

    if (this.state === 'playing') this.update(dt);

    this.renderer.render(this.scene, this.camera);
  }

  updateFps(dt) {
    this.fpsAccum++; this.fpsTimer += dt;
    if (this.fpsTimer >= 0.5) {
      this.currentFps = this.fpsAccum / this.fpsTimer;
      this.fpsAccum = 0; this.fpsTimer = 0;
      if (document.getElementById('opt-fps').checked) this.ui.updateFPS(this.currentFps);
      document.getElementById('fps-counter').classList.toggle('hidden', !document.getElementById('opt-fps').checked);
    }
  }

  update(dt) {
    const { pausePressed } = this.input.update();
    if (pausePressed) { this.togglePause(); return; }

    const input = this.input.state;

    // Day/night progression
    this.dayTime = (this.dayTime + dt / this.dayLength) % 1;
    this.world.updateDayNight(this.dayTime);
    this.world.updateRain(dt);
    if (this.world.playerAreaLight) {
      this.world.playerAreaLight.position.set(this.player.position.x, 5, this.player.position.z);
    }

    // Vehicle or on-foot control
    if (this.player.inVehicle) {
      const v = this.player.inVehicle;
      v.update(dt, input, true);
      if (this.lastVehiclePos) {
        this.distanceDriven += v.position.distanceTo(this.lastVehiclePos);
      }
      this.lastVehiclePos = v.position.clone();
      this.multiplayer.sendVehicleUpdate(v);
      this.missions.update(dt, Math.abs(v.speed) * dt);
    } else {
      this.player.update(dt, input, this.cameraYaw);
      this.missions.update(dt, 0);
    }

    // Weapons (disabled while driving except drive-by would be an extension)
    if (!this.player.inVehicle) {
      const dir = this.player.forward;
      const origin = this.player.position.clone().add(new THREE.Vector3(0, 1.3, 0));
      this.player.weapons.update(dt, input.shoot, origin, dir);
    }

    // Enter/exit vehicle prompt + action
    if (!this.player.inVehicle) {
      const v = this.nearestVehicle();
      this.ui.showInteractPrompt(!!v, 'Press E / Tap ENTER to drive');
      if (input.enter && v) this.tryEnterExitVehicle();
    } else {
      this.ui.showInteractPrompt(false);
      if (input.enter) this.tryEnterExitVehicle();
    }

    // NPCs
    this.npcs.forEach(n => n.update(dt, this.player));

    // Civilian vehicles gentle wander (very light AI: drift forward, turn at random intervals)
    this.allVehicles.forEach(v => {
      if (v.driver) return;
      v._t = (v._t || Utils.rand(0, 10)) + dt;
      if (!v._turnTimer || v._turnTimer <= 0) { v._turnDir = Utils.rand(-0.4, 0.4); v._turnTimer = Utils.rand(2, 5); }
      v._turnTimer -= dt;
      v.heading += v._turnDir * dt;
      v.speed = Utils.lerp(v.speed, 6, dt);
      const nx = v.position.x + Math.sin(v.heading) * v.speed * dt;
      const nz = v.position.z + Math.cos(v.heading) * v.speed * dt;
      if (!this.world.collidesBuilding(nx, nz, 1.2)) { v.group.position.x = nx; v.group.position.z = nz; }
      else v.heading += Math.PI / 2;
      v.group.rotation.y = v.heading;
    });

    // Police vehicles chase via their NPC driver
    this.policeVehicles.forEach(v => {
      if (!v.driver) return;
      const p = this.player.position;
      const dx = p.x - v.position.x, dz = p.z - v.position.z;
      const dist = Math.hypot(dx, dz);
      const targetHeading = Math.atan2(dx, dz);
      v.heading = Utils.angleLerp(v.heading, targetHeading, dt * 2);
      v.speed = Utils.lerp(v.speed, dist > 4 ? v.maxSpeed : 0, dt * 2);
      const nx = v.position.x + Math.sin(v.heading) * v.speed * dt;
      const nz = v.position.z + Math.cos(v.heading) * v.speed * dt;
      if (!this.world.collidesBuilding(nx, nz, 1.2)) { v.group.position.x = nx; v.group.position.z = nz; }
      v.group.rotation.y = v.heading;
      v.wheels.forEach(w => w.rotation.x -= v.speed * dt * 2);
      if (dist < 2.5 && this.police.wanted > 0) this.player.takeDamage(8 * dt);
    });

    this.police.update(dt);

    // Player death / respawn
    if (!this.player.alive) {
      this.ui.notify('Wasted… respawning.');
      setTimeout(() => { this.player.respawn(); this.police.wanted = 0; this.police.updateUI(); }, 1500);
    }

    this.updateCamera(dt);
    this.ui.updateHUD();
    this.minimap.draw();

    this.multiplayer.sendPlayerUpdate();
    this.multiplayer.update(dt);
  }

  /* ---------------- Screen / Menu management ---------------- */
  showScreen(id) {
    document.querySelectorAll('.screen').forEach(el => el.classList.add('hidden'));
    document.getElementById(id).classList.remove('hidden');
  }

  startGame() {
    this.showScreen('__none__'); // hides all
    document.getElementById('hud').classList.remove('hidden');
    this.state = 'playing';
    this.audio.resume();
    this.audio.startMusic();
    this.missions.showActive();
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      document.getElementById('pause-menu').classList.remove('hidden');
      document.exitPointerLock?.();
    } else if (this.state === 'paused') {
      this.state = 'playing';
      document.getElementById('pause-menu').classList.add('hidden');
    }
  }

  quitToMenu() {
    this.state = 'menu';
    document.getElementById('pause-menu').classList.add('hidden');
    document.getElementById('hud').classList.add('hidden');
    this.audio.stopMusic();
    this.showScreen('main-menu');
  }

  saveProgress() {
    const p = this.player;
    const ok = SaveManager.save({
      x: p.position.x, y: p.position.y, z: p.position.z,
      ry: p.group.rotation.y,
      health: p.health, armor: p.armor, money: p.money,
      dayTime: this.dayTime, savedAt: Date.now()
    });
    this.ui.notify(ok ? 'Progress saved.' : 'Save failed.');
  }

  loadProgress() {
    const data = SaveManager.load();
    if (!data) { this.ui.notify('No save found.'); return false; }
    this.player.group.position.set(data.x, data.y, data.z);
    this.player.group.rotation.y = data.ry || 0;
    this.player.health = data.health ?? 100;
    this.player.armor = data.armor ?? 0;
    this.player.money = data.money ?? 500;
    this.dayTime = data.dayTime ?? 0.3;
    this.player.respawnPoint.set(data.x, 0, data.z);
    return true;
  }

  /* ---------------- Menu wiring ---------------- */
  bindMenuEvents() {
    const click = (id, fn) => document.getElementById(id).addEventListener('click', () => { this.audio.uiClick(); fn(); });

    click('btn-play', () => this.startGame());
    click('btn-continue', () => {
      const loaded = this.loadProgress();
      if (!loaded) this.ui.notify('No save found — starting new game.');
      this.startGame();
    });
    click('btn-multiplayer', () => this.showScreen('multiplayer-menu'));
    click('btn-settings', () => this.showScreen('settings-menu'));
    click('btn-settings-back', () => this.showScreen('main-menu'));
    click('btn-mp-back', () => this.showScreen('main-menu'));

    click('btn-mp-connect', () => {
      const url = document.getElementById('mp-server-url').value.trim() || 'http://localhost:3000';
      const name = document.getElementById('mp-player-name').value.trim() || ('Player' + Utils.randInt(100, 999));
      const room = document.getElementById('mp-room-id').value.trim() || 'room-1';
      this.multiplayer.connect(url, name, room);
      if (this.state !== 'playing') this.startGame();
    });

    click('btn-resume', () => this.togglePause());
    click('btn-pause-settings', () => this.showScreen('settings-menu'));
    click('btn-save', () => this.saveProgress());
    click('btn-quit', () => this.quitToMenu());

    // settings tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(btn.dataset.tab).classList.add('active');
      });
    });

    document.getElementById('opt-weather').addEventListener('change', (e) => this.world.setWeather(e.target.value));
    document.getElementById('opt-shadows').addEventListener('change', (e) => { this.renderer.shadowMap.enabled = e.target.checked; });
    document.getElementById('opt-quality').addEventListener('change', (e) => this.applyQualityPreset(e.target.value));
    document.getElementById('opt-vol-master').addEventListener('input', (e) => this.audio.setVolume('master', e.target.value / 100));
    document.getElementById('opt-vol-music').addEventListener('input', (e) => this.audio.setVolume('music', e.target.value / 100));
    document.getElementById('opt-vol-sfx').addEventListener('input', (e) => this.audio.setVolume('sfx', e.target.value / 100));

    // chat input
    const chatInput = document.getElementById('chat-input');
    chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        this.multiplayer.sendChat(chatInput.value);
        chatInput.value = '';
      }
    });
    chatInput.addEventListener('focus', () => { this._chatFocused = true; });
    chatInput.addEventListener('blur', () => { this._chatFocused = false; });
  }
}

/* Helper: hide all screens including none-id fallback */
const _origShowScreen = Game.prototype.showScreen;
Game.prototype.showScreen = function (id) {
  document.querySelectorAll('.screen').forEach(el => el.classList.add('hidden'));
  const el = document.getElementById(id);
  if (el) el.classList.remove('hidden');
};

/* ============================== ENTRY POINT ================================= */
window.addEventListener('DOMContentLoaded', () => {
  try {
    if (typeof THREE === 'undefined') {
      throw new Error('Three.js failed to load from the CDN (cdnjs.cloudflare.com). Check your internet connection or disable any ad-blocker/VPN blocking it, then reload.');
    }
    const game = new Game();
    window.__game = game; // exposed for debugging
    game.init().catch(err => {
      console.error(err);
      document.getElementById('loading-text').textContent = 'Failed to initialize: ' + err.message;
    });
  } catch (err) {
    console.error(err);
    const text = document.getElementById('loading-text');
    if (text) text.textContent = 'Failed to load: ' + err.message;
    const bar = document.getElementById('loading-bar');
    if (bar) bar.style.background = '#cc3333';
  }
});
