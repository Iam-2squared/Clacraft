let ctx,
  enabled = true
export function audio(on) {
  enabled = on
}
export function unlock() {
  if (!enabled || !window.AudioContext) return
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
}
function tone(hz, end, duration, type = 'sine', vol = 0.04, delay = 0) {
  if (!enabled || !ctx) return
  const time = ctx.currentTime + delay
  const o = ctx.createOscillator(),
    gain = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(hz, time)
  o.frequency.exponentialRampToValueAtTime(end, time + duration)
  gain.gain.setValueAtTime(0.0001, time)
  gain.gain.linearRampToValueAtTime(vol, time + 0.009)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration)
  o.connect(gain)
  gain.connect(ctx.destination)
  o.start(time)
  o.stop(time + duration + 0.01)
}
export function sound(kind) {
  if (kind === 'tap') tone(520, 790, 0.085, 'triangle', 0.067)
  if (kind === 'select') tone(350, 250, 0.049, 'square', 0.017)
  if (kind === 'place') {
    tone(240, 68, 0.108, 'triangle', 0.18)
    tone(100, 46, 0.16, 'sine', 0.08)
  }
  if (kind === 'mine')
    for (let i = 0; i < 4; i++) tone(125 + Math.random() * 165, 42, 0.083, 'sawtooth', 0.027, i * 0.018)
  if (kind === 'step') tone(105, 36, 0.082, 'triangle', 0.06)
  if (kind === 'hurt') tone(190, 45, 0.32, 'square', 0.057)
  if (kind === 'jump') tone(162, 324, 0.17, 'triangle', 0.04)
  if (kind === 'craft' || kind === 'start')
    for (const [j, hz] of [392, 493.88, 587.33, 784].entries()) tone(hz, hz, 0.43, 'sine', 0.042, j * 0.082)
}
