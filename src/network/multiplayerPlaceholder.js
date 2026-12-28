/**
 * Placeholder antarmuka bersih untuk kesiapan multiplayer (WebSocket/WebRTC).
 * Saat ini berjalan penuh sebagai single-player lokal.
 */
export class NetworkClient {
  constructor(options = {}) {
    this.mode = 'single-player';
    this.endpoint = options.endpoint || null;
    this.connected = false;
  }
  async connect() {
    this.connected = false;
    return { ok: true, mode: this.mode, note: 'Multiplayer belum diaktifkan.' };
  }
  sendTransform(_state) {}
  onRemotePlayer(_callback) {}
  disconnect() { this.connected = false; }
}
