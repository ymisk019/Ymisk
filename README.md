# Vice District — HTML/CSS/JS Open-World Demo

A GTA V–inspired open-world game built with **plain HTML, CSS, and JavaScript**,
rendered in 3D with **Three.js** (loaded from a CDN — the only external
dependency for the client). A separate **Node.js + Socket.IO** server adds
basic online multiplayer.

## Files

```
index.html          Structure: menus, HUD, mobile controls, canvas
style.css            All styling, responsive layout, mobile control skins
script.js             Entire game engine (OOP, single file, heavily commented)
server/server.js      Node.js + Socket.IO multiplayer backend
server/package.json   Server dependencies
```

## Running the game (single player, no install needed)

Just open `index.html` in a modern desktop or mobile browser (Chrome, Edge,
Firefox, Safari). Three.js and Socket.IO's client library load from
`cdnjs.cloudflare.com`, so you need an internet connection the first time
(browsers cache the files afterward). Because the game uses ES6 modules-free
`<script>` tags and `fetch`-free assets, you can also serve it locally with
any static server, e.g.:

```bash
npx serve .
# or
python3 -m http.server 8080
```

Opening via `file://` directly also works, since no fetch/XHR calls are made
for local files.

## Running multiplayer

```bash
cd server
npm install
npm start
```

This starts the server on `http://localhost:3000`. In the game's
**Multiplayer** menu, enter that URL (or your deployed server's URL), a
player name, and a room ID, then press **Connect & Play**. Everyone who joins
the same room ID sees each other move, drive, and chat in real time.

To play across devices/networks, deploy `server/` to any Node host (Render,
Railway, Fly.io, a VPS, etc.) and put its public URL in the client's
"Server URL" field. Make sure the host allows WebSocket connections.

## Controls

**Desktop:** WASD move, Shift run, Space jump, E enter/exit vehicle,
Left-click shoot, Right-click aim, F interact, Esc pause. Click the canvas
once to lock the mouse for camera look.

**Mobile:** left joystick to move, right joystick to look/steer, and dedicated
buttons for jump, run, shoot, enter, exit, interact, accelerate, brake, and
handbrake. All touch controls support true multitouch (e.g. hold run + move +
shoot at once).

Device type is detected automatically (user agent + pointer/hover media
queries) and re-evaluated on every resize/orientation change, so rotating a
tablet or resizing a desktop window updates the control scheme instantly with
no reload.

## What's implemented

- Procedurally generated open-world city (road grid, varied building blocks,
  street lamps, parks/empty lots) — not a hand-authored map, so every session
  looks the same (seeded by the fixed generation rules) but is fully explorable.
- Third-person character controller: walk, run, jump, gravity, building
  collision (AABB), smooth spring-arm camera with mouse-look / right joystick.
- Vehicles: enter/exit, arcade-style driving physics (acceleration, braking,
  handbrake, steering, building collision bounce), civilian traffic with
  simple wander AI, police vehicles that actively chase the player.
- NPC pedestrians with wander AI, ragdoll-style "death" pose, and combat.
- Weapon system (fists / pistol / SMG) with hitscan raycasting, muzzle flash,
  synthesized gunshot sound, ammo, and fire-rate cooldowns.
- Wanted level (0–5 stars) that rises from violence, decays over time, and
  scales police vehicle spawns.
- Money, health, and armor systems with damage absorption.
- Mission system: drive-distance objective, reach-the-marker delivery,
  kill-count objective, and "evade the police" objective, each with rewards.
- Full day/night cycle driving sun position, sky color, and light intensity;
  weather switch for sunny / rain (particle system) / fog (scene fog + sky).
- Rotating top-down minimap (canvas 2D) showing roads, buildings, NPCs,
  police, mission marker, and other online players.
- Complete UI flow: loading screen with progress bar, main menu, settings
  (graphics/audio/controls tabs), multiplayer menu, pause menu, HUD (health,
  armor, money, weapon/ammo, wanted stars, FPS counter, minimap, interact
  prompts, notifications, chat).
- Save/Load via `localStorage` (position, health, armor, money, time of day).
- Basic multiplayer: rooms, player name tags via synced NPC-style avatars,
  position/rotation sync, vehicle sync, global chat, live online count.

## Known limitations & what you'd add for a production game

This is a genuinely playable **tech-demo scale** open world, not a shipped
GTA-caliber game — some things are intentionally simplified because they
require assets or systems outside what plain HTML/CSS/JS can generate:

- **Graphics**: uses primitive geometry (boxes, cylinders, spheres) and flat
  colors instead of sculpted models/textures, because no 3D model or texture
  files are bundled. To upgrade: author or license `.glb` models (e.g. from
  Kenney.nl, Sketchfab, or Mixamo for character rigs/animations) and load them
  with `THREE.GLTFLoader`; add PBR texture maps for realistic materials.
- **Audio**: all sound effects and the music loop are synthesized live with
  the Web Audio API (oscillators/noise), so the project ships with zero audio
  files. For richer sound, replace `AudioManager`'s tone/noise generators with
  `<audio>`/`AudioBufferSourceNode` playback of licensed SFX and music tracks
  (e.g. from Freesound.org, Zapsplat, or a composed OGG/MP3 soundtrack).
  Browsers also require a user gesture before audio starts — the game resumes
  the AudioContext on "Play"/"Connect", which satisfies that requirement.
- **Physics**: movement/collision is simplified AABB + arcade math, not a real
  physics engine. For proper ragdolls, suspension, and car-to-car collision
  response, integrate **Cannon-es** or **Ammo.js** (both work alongside
  Three.js).
- **AI**: pedestrian/police AI is a lightweight state machine (wander/chase),
  not real pathfinding. For city-scale navigation around buildings, add a
  navmesh/grid pathfinder (e.g. `three-pathfinding` or a custom A*).
- **Multiplayer**: the bundled server is intentionally minimal (in-memory
  rooms, no persistence, no authoritative anti-cheat validation). For a real
  multiplayer game you'd want server-authoritative movement, interpolation,
  reconciliation, and a database-backed persistence layer.
- **Assets/scale**: the city is procedurally boxed rather than a large,
  hand-crafted GTA-style map with interiors, unique landmarks, and a full
  economy — extending it further is mostly a matter of content, not
  architecture (the class structure — `World`, `Vehicle`, `NPC`, `Player`,
  `MissionManager`, etc. — is designed to be extended rather than rewritten).

## Architecture notes (for extending the code)

`script.js` is organized as independent, single-responsibility ES6 classes:

- `AudioManager`, `SaveManager`, `InputManager` — platform/service layers.
- `World`, `Vehicle`, `Character` (base for `Player`/`NPC`), `WeaponSystem`,
  `PoliceSystem`, `MissionManager`, `MiniMap` — gameplay systems.
- `UIManager`, `MultiplayerManager` — presentation and networking.
- `Game` — the orchestrator; owns the Three.js scene/camera/renderer, the
  fixed-timestep-ish update loop (`requestAnimationFrame` with delta-time),
  and all menu/state wiring.

Everything reads a single per-frame `InputManager.state` object, so adding a
new control scheme (gamepad, remap, etc.) only requires updating
`InputManager.update()` — the rest of the game never touches raw
keyboard/touch events directly.
