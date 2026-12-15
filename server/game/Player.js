export default class Player {
  constructor({ id, name, avatar = 0, socketId = null, bot = false, chips = 1000, reconnectToken = null }) {
    this.id = id;
    this.socketId = socketId;
    this.name = name;
    this.avatar = avatar;
    this.bot = bot;
    this.chips = chips;
    this.seat = null;
    this.ready = false;
    this.connected = true;
    this.reconnectToken = reconnectToken;
    this.holeCards = [];
    this.folded = false;
    this.allIn = false;
    this.bet = 0;
    this.contributed = 0;
    this.lastAction = '';
    this.revealed = false;
    this.handResult = null;
    this.leaveAfterHand = false;
    this.disconnectedAt = null;
    this.disconnectTimer = null;
  }
}
