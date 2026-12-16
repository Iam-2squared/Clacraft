let ctx,enabled=true
export function audio(on){enabled=on}
export function unlock(){
  if(!enabled||!window.AudioContext)return
  if(!ctx)ctx=new AudioContext()
  if(ctx.state==='suspended')ctx.resume().catch(()=>{})
}
function tone(hz,end,duration,type='sine',vol=.04,delay=0){
  if(!enabled||!ctx)return
  const time=ctx.currentTime+delay
  const o=ctx.createOscillator(),gain=ctx.createGain()
  o.type=type;o.frequency.setValueAtTime(hz,time);o.frequency.exponentialRampToValueAtTime(end,time+duration)
  gain.gain.setValueAtTime(.0001,time);gain.gain.linearRampToValueAtTime(vol,time+.009)
  gain.gain.exponentialRampToValueAtTime(.0001,time+duration)
  o.connect(gain);gain.connect(ctx.destination)
  o.start(time);o.stop(time+duration+.01)
}
export function sound(kind){
  if(kind==='tap')tone(520,790,.085,'triangle',.067)
  if(kind==='select')tone(350,250,.049,'square',.017)
  if(kind==='place'){tone(240,68,.108,'triangle',.18);tone(100,46,.16,'sine',.08)}
  if(kind==='mine')for(let i=0;i<4;i++)tone(125+Math.random()*165,42,.083,'sawtooth',.027,i*.018)
  if(kind==='step')tone(105,36,.082,'triangle',.06)
  if(kind==='hurt')tone(190,45,.32,'square',.057)
  if(kind==='jump')tone(162,324,.17,'triangle',.04)
  if(kind==='craft'||kind==='start')for(const [j,hz] of [392,493.88,587.33,784].entries())tone(hz,hz,.43,'sine',.042,j*.082)
}
