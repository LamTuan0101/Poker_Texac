import crypto from 'node:crypto';
import Room from './Room.js';

export default class RoomManager {
  constructor() { this.rooms = new Map(); }

  create(options) {
    let code;
    do { code = crypto.randomBytes(3).toString('hex').toUpperCase(); } while (this.rooms.has(code));
    const room = new Room({ code, ownerId: options.ownerId, ...options });
    this.rooms.set(code, room);
    return room;
  }

  get(code) { return this.rooms.get(String(code).trim().toUpperCase()) || null; }

  delete(code) { this.rooms.delete(code); }
}
