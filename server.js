/**
 * VICE DISTRICT — Multiplayer Server
 * Node.js + Socket.IO backend supporting multiple rooms.
 *
 * Run with:
 *   cd server
 *   npm install
 *   npm start
 *
 * The client (index.html / script.js) connects via the "Multiplayer" menu.
 * Default local URL: http://localhost:3000
 */

const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Vice District multiplayer server is running.\n');
});

const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

/**
 * rooms = {
 *   [roomId]: {
 *     players: { [socketId]: { name } }
 *   }
 * }
 */
const rooms = {};

function getRoom(roomId) {
  if (!rooms[roomId]) rooms[roomId] = { players: {} };
  return rooms[roomId];
}

function broadcastRoomState(roomId) {
  const room = getRoom(roomId);
  const count = Object.keys(room.players).length;
  io.to(roomId).emit('room_state', { count });
}

io.on('connection', (socket) => {
  let currentRoom = null;
  let playerName = 'Player';

  socket.on('join_room', ({ room, name }) => {
    currentRoom = room || 'room-1';
    playerName = (name || 'Player').toString().slice(0, 16);

    socket.join(currentRoom);
    const r = getRoom(currentRoom);
    r.players[socket.id] = { name: playerName };

    socket.to(currentRoom).emit('player_joined', { id: socket.id, name: playerName });
    broadcastRoomState(currentRoom);

    console.log(`[join] ${playerName} (${socket.id}) -> room "${currentRoom}" (${Object.keys(r.players).length} online)`);
  });

  socket.on('player_update', (data) => {
    if (!currentRoom) return;
    socket.to(currentRoom).emit('player_update', {
      id: socket.id,
      name: playerName,
      x: data.x, y: data.y, z: data.z, ry: data.ry
    });
  });

  socket.on('vehicle_update', (data) => {
    if (!currentRoom) return;
    socket.to(currentRoom).emit('vehicle_update', {
      id: data.id, x: data.x, y: data.y, z: data.z, ry: data.ry
    });
  });

  socket.on('chat_message', (data) => {
    if (!currentRoom) return;
    const text = (data && data.text ? data.text : '').toString().slice(0, 120);
    if (!text.trim()) return;
    io.to(currentRoom).emit('chat_message', { name: playerName, text });
    console.log(`[chat:${currentRoom}] ${playerName}: ${text}`);
  });

  socket.on('disconnect', () => {
    if (currentRoom && rooms[currentRoom]) {
      delete rooms[currentRoom].players[socket.id];
      socket.to(currentRoom).emit('player_left', { id: socket.id, name: playerName });
      broadcastRoomState(currentRoom);
      console.log(`[leave] ${playerName} (${socket.id}) left room "${currentRoom}"`);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Vice District multiplayer server listening on port ${PORT}`);
});
