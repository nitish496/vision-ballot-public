// Protocol-level model of the supplied Arduino sketch, not a radio/GPIO emulator.
// Same health identity check, device key, heartbeat and one-shot button request.
class Esp32Simulator {
  constructor(base, boothId, deviceKey) {
    Object.assign(this, { base, boothId, deviceKey, ready: false });
  }
  async connect() {
    this.ready = false;
    const health = await fetch(this.base + '/health');
    if (!health.ok || !(await health.text()).includes('"service":"vision-ballot"')) return false;
    const result = await this.send('/api/evm/heartbeat', { boothId: this.boothId });
    this.ready = result.status === 200;
    return this.ready;
  }
  async send(route, body) {
    const response = await fetch(this.base + route, { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-EVM-Device-Key': this.deviceKey },
      body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
    return { status: response.status, json: await response.json() };
  }
  press(buttonIndex) {
    if (!this.ready) throw new Error('Device not ready');
    return this.send('/api/evm/vote', { boothId: this.boothId, buttonIndex });
  }
}
module.exports = { Esp32Simulator };
