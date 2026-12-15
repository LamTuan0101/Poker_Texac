import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import RoomManager from './game/RoomManager.js';
import registerSocketHandler from './socket/socketHandler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true, credentials: true } });
const roomManager = new RoomManager();

app.use(express.json());
app.use('/vendor/gsap', express.static(path.join(__dirname, '..', 'node_modules', 'gsap', 'dist')));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/health', (_req, res) => res.json({
  status: 'ok',
  rooms: roomManager.rooms.size,
  uptime: process.uptime()
}));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

registerSocketHandler(io, roomManager);

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Royal Felt Poker đang chạy tại http://0.0.0.0:${PORT}`);
});
