import {playerRay} from './combat.js'
import { herdAnimals } from './pasture.js'
import {gearSpecs} from './expansion.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, hash } from './world.js'
import { Terrain, terrainMaterials } from './mesh.js'
import { solid, wet, coords } from './rules.js'
import { eyeY } from './player.js'
import { aliveAnimal, animalKinds, animalRay, animalReach, animalPose } from './animals.js'

const cube = new T.BoxGeometry()
const paint = new Map()
function colorMat(color) {
  if (!paint.has(color)) paint.set(color, new T.MeshLambertMaterial({ color }))
  return paint.get(color)
}
function part(parent, x, y, z, sx, sy, sz, color) {
  const block = new T.Mesh(cube, colorMat(color))
  block.position.set(x, y, z)
  block.scale.set(sx, sy, sz)
  parent.add(block)
  return block
}
const skyVertex = `
varying vec3 ray;
void main(){
  ray = position;
  vec4 p=projectionMatrix * modelViewMatrix * vec4(position,1.);
  gl_Position=p.xyww;
}`
const skyFragment = `
varying vec3 ray;
uniform float day;
uniform vec3 sun;
uniform float dusk;
void main(){
  vec3 d=normalize(ray);
  float t=pow(clamp(d.y*1.95,0.,1.),.6);
  vec3 night=mix(vec3(.085,.117,.23),vec3(.008,.013,.052),t);
  vec3 blue=mix(vec3(.97,.957,.74),vec3(.018,.337,.965),t);
  blue=mix(blue,vec3(1.,.41,.18),dusk*(1.-t)*.81);
  vec3 col=mix(night,blue,day);
  vec3 dif=d-sun;
  float a=length(dif);
  col+=vec3(1.,.74,.31)*day*(.025/(a+.062)+.28*exp(-a*5.));
  float box=max(abs(dif.y),abs(dot(normalize(cross(sun,vec3(0.,1.,0.))),dif)));
  if(a<.13&&box<.053)col=vec3(1.8,1.69,1.15);
  if(day<.8&&d.y>0.){
    vec2 g=floor(d.xz/(d.y+.35)*210.);
    float r=fract(sin(dot(g,vec2(12.9898,78.233)))*43758.5453);
    if(r>.998)col+=vec3((.8-day)*.81);
  }
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`
function skyDome() {
  const material = new T.ShaderMaterial({
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
    uniforms: { day: { value: 1 }, sun: { value: new T.Vector3() }, dusk: { value: 0 } },
    side: T.BackSide,
    depthWrite: false
  })
  const sky = new T.Mesh(new T.SphereGeometry(260, 32, 16), material)
  sky.renderOrder = -20
  sky.frustumCulled = false
  return sky
}
function clouds() {
  const geos = []
  for (let i = 0; i < 48; i++) {
    const angle = hash(i, 88) * Math.PI * 2,
      r = 65 + hash(i, 78) * 140
    const x = Math.sin(angle) * r,
      z = Math.cos(angle) * r,
      y = 57 + Math.floor(hash(i, 90) * 30)
    for (let j = 0; j < 5; j++) {
      const w = 8 + Math.floor(hash(i, j) * 17),
        h = 2 + Math.floor(hash(j + 80, i) * 7),
        d = 7 + Math.floor(hash(i, j + 4) * 12)
      const g = new T.BoxGeometry(w, h, d)
      const col = []
      for (let k = 0; k < 24; k++) {
        const l = [0.86, 0.94, 1.12, 0.76, 1, 0.94][Math.floor(k / 4)]
        col.push(l, l + 0.02, l + 0.02)
      }
      g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
      g.translate(
        x + Math.floor(hash(i, j + 15) * 32),
        y + h / 2 + j * 0.035,
        z + Math.floor(hash(i + 16, j) * 16)
      )
      geos.push(g)
    }
  }
  const geo = mergeGeometries(geos)
  for (const g of geos) g.dispose()
  return new T.Mesh(
    geo,
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.89, fog: false })
  )
}

export const suits = ['#eb723c', '#45a86b', '#518dd4', '#ae6dc9', '#eb486a', '#d5a33c', '#4abbba', '#67739a']
function avatar(skin) {
  const figure = new T.Group(),
    suit = suits[skin % 8],
    ink = '#25283a',
    leather = '#874a32'
  const parts = []
  part(figure, 0, 0.95, 0, 0.56, 0.61, 0.34, suit)
  part(figure, 0, 1.5, 0, 0.6, 0.54, 0.54, suit)
  part(figure, 0, 1.48, -0.27, 0.49, 0.33, 0.05, '#ffce94')
  for (const sign of [-1, 1]) {
    part(figure, sign * 0.12, 1.51, -0.31, 0.056, 0.085, 0.04, ink)
    const leg = part(figure, sign * 0.148, 0.36, 0, 0.255, 0.61, 0.28, ink)
    const arm = part(figure, sign * 0.37, 0.94, 0, 0.166, 0.56, 0.27, suit)
    parts.push(leg, arm)
    part(figure, sign * 0.15, 0.08, 0, 0.26, 0.16, 0.33, leather)
  }
  part(figure, 0, 1.74, -0.1, 0.68, 0.12, 0.66, '#ffbe42')
  part(figure, 0, 1.21, 0, 0.66, 0.14, 0.45, '#ffe67b')
  part(figure, 0, 0.97, 0.23, 0.45, 0.54, 0.24, leather)
  part(figure, 0, 1.114, 0.36, 0.48, 0.18, 0.05, '#b36c42')
  part(figure, 0, 1.04, 0.396, 0.085, 0.13, 0.027, '#f6bc5b')
  part(figure, 0, 0.88, 0.36, 0.3, 0.14, 0.05, '#6c392a')
  part(figure, 0, 1.66, 0.276, 0.18, 0.14, 0.02, '#ffb740')
  figure.userData.parts = parts
  return figure
}
const shadowShape = new T.PlaneGeometry(0.72, 0.78)
const shadowInk = new T.MeshBasicMaterial({
  color: 0x221937,
  transparent: true,
  opacity: 0.26,
  depthWrite: false
})
function bunny() {
  const animal = new T.Group(),
    fur = '#fff5dc'
  part(animal, 0, 0.31, 0, 0.5, 0.47, 0.69, fur)
  part(animal, 0, 0.56, 0.31, 0.51, 0.44, 0.46, fur)
  part(animal, 0, 0.32, -0.37, 0.24, 0.2, 0.24, fur)
  for (const k of [-1, 1]) {
    part(animal, k * 0.15, 0.91, 0.26, 0.135, 0.42, 0.13, fur)
    part(animal, k * 0.15, 0.92, 0.33, 0.074, 0.3, 0.02, '#ffab94')
    part(animal, k * 0.155, 0.61, 0.553, 0.069, 0.084, 0.03, '#302733')
    part(animal, k * 0.18, 0.097, 0.18, 0.16, 0.17, 0.43, fur)
  }
  part(animal, 0, 0.49, 0.56, 0.096, 0.065, 0.045, '#ff9586')
  const shadow = new T.Mesh(shadowShape, shadowInk)
  shadow.rotation.x = -Math.PI / 2
  shadow.name = 'contact'
  animal.add(shadow)
  return animal
}
function animalModel(kind) {
  if (kind === 'rabbit') return bunny()
  const root = new T.Group(), legs=[]
  root.userData.legs=legs
  const sheep = kind === 'sheep', coat = sheep ? '#fff1d3' : '#f0a4a1', hoof = sheep ? '#62595b' : '#ad7179'
  part(root, 0, sheep ? 0.66 : 0.55, 0, 0.79, 0.66, 1.11, coat)
  part(root, 0, sheep ? 0.83 : 0.59, 0.63, 0.59, 0.53, 0.54, sheep ? '#bdad9d' : coat)
  if (sheep) part(root, 0, 1.08, 0.59, 0.7, 0.22, 0.46, '#fcf6e9')
  else {
    part(root, 0, 0.5, 0.94, 0.41, 0.23, 0.17, '#fdd1bb')
    part(root, 0.09, 0.51, 1.03, 0.05, 0.06, 0.025, '#aa676f')
    part(root, -0.09, 0.51, 1.03, 0.05, 0.06, 0.025, '#aa676f')
  }
  for (const k of [-1, 1]) {
    part(root, k * 0.27, sheep ? 0.83 : 0.9, 0.62, 0.18, sheep ? 0.15 : 0.22, 0.17, sheep ? '#a18b79' : '#e88e91')
    part(root, k * 0.16, sheep ? 0.91 : 0.68, 0.91, 0.061, 0.077, 0.028, '#282333')
    for (const z of [-0.37, 0.39]) {
      const leg=new T.Group()
      leg.position.set(k*0.25,0.43,z)
      root.add(leg)
      part(leg, 0, -0.20, 0, 0.19, 0.43, 0.23, sheep ? '#9c8a7b' : coat)
      part(leg, 0, -0.34, 0, 0.205, 0.14, 0.254, hoof)
      legs.push({leg,phase:k*(z<0?1:-1)})
    }
  }
  part(root, 0, 0.54, -0.59, 0.15, 0.16, 0.19, coat)
  const shadow = new T.Mesh(shadowShape, shadowInk)
  shadow.rotation.x = -Math.PI / 2
  shadow.name = 'contact'
  root.add(shadow)
  return root
}
// A shared 8 by 7 pixel fire fits inside the opening on each furnace face.
function fireModel(){
  const pixels=new Uint8Array(8*7*4)
  const palette=[0x301f22,0x931e0a,0xf35011,0xff9620,0xffdf52,0xffffb9]
  const rows=['23333232','34455443','23445542','12344332','01233210','00120100','00010000']
  rows.forEach((row,y)=>[...row].forEach((c,x)=>{
    const rgb=palette[c]
    pixels.set([rgb>>16,(rgb>>8)&255,rgb&255,255],4*(y*8+x))
  }))
  const map=new T.DataTexture(pixels,8,7)
  map.colorSpace=T.SRGBColorSpace
  map.needsUpdate=true
  const planes=[0,1,2,3].map(side=>new T.PlaneGeometry(.5,7/16).translate(0,6.5/16,.501).rotateY(side*Math.PI/2))
  const geo=mergeGeometries(planes)
  for(const p of planes)p.dispose()
  return new T.Mesh(geo,new T.MeshBasicMaterial({map}))
}
const hitInk = colorMat('#f38760')
export class View {
  constructor(canvas, atlas) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false
    })
    this.scene = new T.Scene()
    this.camera = new T.PerspectiveCamera(64, 1, 0.045, 350)
    this.camera.rotation.order = 'YXZ'
    this.scene.fog = new T.Fog('#c1ebfa', 35, 138)
    this.mats = terrainMaterials(atlas)
    this.sky = skyDome()
    this.cloud = clouds()
    this.hemi = new T.HemisphereLight(0xfff8eb, 0xb2e2ff, 2.1)
    this.sun = new T.DirectionalLight(0xffe3b0, 2.16)
    this.sun.position.set(-6, 10, 4)
    this.scene.add(this.sky, this.cloud, this.hemi, this.sun)
    this.outline = new T.LineSegments(
      new T.EdgesGeometry(cube),
      new T.LineBasicMaterial({ color: 0xfff4b2, transparent: true, opacity: 0.96 })
    )
    this.outline.scale.setScalar(1.008)
    this.scene.add(this.outline)
    this.players = new Map()
    this.wildlife = []
    this.fauna = new Map()
    this.fires = new Map()
    this.faunaClock = 0
    this.dust = []
    this.quality = 1
    this.scale = 1
    this.resize()
  }
  resize() {
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      [0.72, 1.18, 1.75][this.quality],
      Math.sqrt([820000, 1850000, 3450000][this.quality] / (innerWidth * innerHeight))
    )
    this.renderer.setPixelRatio(ratio * this.scale)
    this.renderer.setSize(innerWidth, innerHeight, false)
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
  }
  showFire(i,until){
    const prior=this.fires.get(i)
    if(until<=Date.now()){
      if(prior)prior.entity.removeFromParent()
      this.fires.delete(i)
      return
    }
    if(prior){prior.until=until;return}
    this.flame??=fireModel()
    const entity=this.flame.clone(),[x,y,z]=coords(i)
    entity.position.set(x+.5,y,z+.5)
    this.scene.add(entity)
    this.fires.set(i,{entity,until})
  }
  setWorld(w, menu) {
    for(const {entity} of this.fires.values())entity.removeFromParent()
    this.fires.clear()
    this.clearAnimals()
    if (this.terrain) this.terrain.dispose()
    for (const e of [...this.wildlife, ...this.dust]) e.removeFromParent()
    this.wildlife = []
    this.dust = []
    this.world = w
    this.menu = menu
    this.terrain = new Terrain(this.scene, w, this.mats)
    this.outline.visible = false
    this.camera.fov = menu ? 55 : 73
    this.camera.updateProjectionMatrix()
    if (menu) {
      this.camera.position.set(0, 30.15, 32.25)
      this.camera.rotation.set(-0.088, 0, 0, 'YXZ')
      this.terrain.update(0, 31, 126, 300, true)
    }
    if (!menu) return
    for (const [x, z, a] of [
      [-4, 24, 0.72],
      [6, 22, -0.8],
      [13, 12, -1.2],
      [-7, 18, 1],
      [26, 7, 0.44],
      [-17, 25, 2.5],
      [8, -18, 0.54],
      [-29, -17, 1.38]
    ]) {
      const e = bunny()
      this.wildlife.push(e)
      e.rotation.y = a
      e.position.set(x + 0.5, w.floor(x, z) + 1, z + 0.5)
      e.userData = { x, z }
      this.scene.add(e)
    }
    if (menu) this.wildlife[0].scale.setScalar(1.28)
  }
  change(x, y, z, b, color) {
    this.terrain.invalidate(x, z)
    if (!b && color) {
      for (let j = 0; j < 7; j++) {
        const e = part(this.scene, x + Math.random(), y + 0.6, z + Math.random(), 0.11, 0.11, 0.11, color)
        e.userData = {
          speed: new T.Vector3((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3),
          life: 0.38
        }
        this.dust.push(e)
      }
    }
  }
  peer(id, info) {
    if (this.players.has(id)) this.drop(id)
    const entity = avatar(info.skin)
    const tag = document.createElement('span')
    tag.className = 'nameplate'
    tag.textContent = info.name
    document.getElementById('labels').append(tag)
    this.scene.add(entity)
    entity.visible = false
    this.players.set(id, { entity, tag, pos: null, pvp:!!info.pvp })
    if (info.pos) this.move(id, info.pos)
    if(info.gear)this.gear(id,info.gear)
  }
  gear(id,ids){
    const entity=this.players.get(id)?.entity
    if(!entity)return
    entity.getObjectByName('equipment')?.removeFromParent()
    const g=new T.Group()
    g.name='equipment';entity.add(g)
    const [head,body,legs,feet,guard,hand]=ids.map(i=>gearSpecs[i])
    if(head)part(g,0,1.73,-.05,.71,.21,.73,head.color)
    if(body)part(g,0,.96,0,.625,.48,.39,body.color)
    for(const side of [-1,1]){
      if(body)part(g,.37*side,1.13,0,.224,.22,.32,body.color)
      if(legs)part(g,.15*side,.51,0,.27,.33,.33,legs.color)
      if(feet)part(g,.15*side,.11,-.014,.28,.215,.39,feet.color)
    }
    if(guard){
      part(g,.51,.87,-.26,.48,.59,.09,guard.color)
      part(g,.51,.87,-.32,.18,.18,.04,'#ffe49a')
    }
    if(hand){
      const held=new T.Group();g.add(held)
      held.position.set(-.46,.76,-.21);held.rotation.x=-.81
      part(held,0,0,0,.065,.36,.065,'#79462a')
      if(hand.role==='sword'){
        part(held,0,.12,0,.27,.055,.095,'#e9ac42')
        part(held,0,.44,0,.11,.59,.073,hand.color)
        part(held,0,.77,0,.057,.09,.05,hand.color)
      }else{
        part(held,0,.29,0,.064,.46,.064,'#79462a')
        part(held,0,.49,0,hand.role==='pick'?.45:.22,hand.role==='spade'?.24:.13,.12,hand.color)
      }
    }
  }
  move(id, pos) {
    const p = this.players.get(id)
    if (!p) return
    if (!p.pos) p.entity.position.set(...pos.slice(0, 3))
    p.pos = pos
  }
  drop(id) {
    const p = this.players.get(id)
    if (!p) return
    p.entity.removeFromParent()
    p.tag.remove()
    this.players.delete(id)
  }
  clear() {
    for (const id of this.players.keys()) this.drop(id)
    this.clearAnimals()
  }
  clearAnimals() {
    for (const a of this.fauna.values()) a.entity.removeFromParent()
    this.fauna.clear()
  }
  animals(list, serverTime) {
    this.clearAnimals()
    this.faunaClock = Number.isFinite(serverTime) ? serverTime - Date.now() : 0
    if (Array.isArray(list)) for (const item of list) this.animal(item)
  }
  pasture(i,pen) {
    const herd=pen?herdAnimals(pen):[]
    for(const [id,a] of this.fauna)if(a.state.home===i&&!herd.some(p=>p.id===id&&a.state.kind===p.kind)){
      a.entity.removeFromParent()
      this.fauna.delete(id)
    }
    for(const state of herd)this.animal(state)
  }
  animal(item, hurt = false) {
    if (!item || !Number.isInteger(item.id) || item.id < 0 || (item.id>=64&&!item.wild&&!Number.isInteger(item.home)) || !Object.hasOwn(animalKinds,item.kind)) return
    let prior = this.fauna.get(item.id)
    if(prior&&(prior.state.kind!==item.kind||item.route?.length===0)){
      prior.entity.removeFromParent()
      this.fauna.delete(item.id)
      prior=null
    }
    if(item.route?.length===0)return
    if (prior) {
      if (hurt) prior.flash = performance.now() + 170
      prior.state = item
      return
    }
    const entity = animalModel(item.kind)
    entity.visible = false
    const parts=[]
    entity.traverse(e=>{if(e.isMesh && e.name!=='contact')parts.push([e,e.material])})
    entity.rotation.y = (item.id * 2.539)%(Math.PI*2)
    this.scene.add(entity)
    this.fauna.set(item.id, { entity, parts, state: item, flash: 0 })
  }
  validAnimal(a) {
    const x = Math.floor(a.x), z = Math.floor(a.z), above = this.world.get(x,a.y,z)
    const upper=this.world.get(x,a.y+1,z)
    return solid(this.world.get(x,a.y-1,z)) && !solid(above) && !wet(above) && (!(a.home||a.wild)||(!above&&!upper))
  }
  hitPlayer(id){
    const p=this.players.get(id)
    if(!p)return
    p.flashUntil=performance.now()+180
    if(!p.flashing){
      p.flashing=[]
      p.entity.traverse(o=>{
        if(!o.isMesh)return
        p.flashing.push([o,o.material])
        o.material=hitInk
      })
    }
  }
  playerTarget(reach){
    if(this.menu||!this.players.size)return null
    const origin=this.camera.position.toArray(),dir=this.camera.getWorldDirection(new T.Vector3()).toArray()
    let best=null
    for(const [id,p] of this.players){
      if(!p.pvp||!p.pos||!p.entity.visible)continue
      const d=playerRay(origin,dir,p.entity.position.toArray())
      if(d<reach){best={id,dist:d};reach=d}
    }
    return best
  }
  animalTarget(reach = animalReach) {
    if (this.menu || !(reach > 0)) return null
    const ray = this.camera.getWorldDirection(new T.Vector3()).toArray()
    const origin = this.camera.position.toArray()
    let best = null, dist = Math.min(reach, animalReach)
    for (const e of this.fauna.values()) {
      const a = e.state, at=Date.now()+this.faunaClock, pose=animalPose(a,at)
      if (!aliveAnimal(a,at) || pose.hidden || !this.validAnimal(pose)) continue
      const d = animalRay(origin,ray,pose,dist)
      if (d < dist) { best = a.id; dist = d }
    }
    return best
  }
  draw(time, dt, player, hit, phase = 0.42) {
    const cam = this.camera,
      menu = this.menu
    if (menu) {
      const portrait = cam.aspect < 0.92
      cam.position.x = portrait ? 4.0 : 0
      cam.rotation.y = (portrait ? -0.262 : 0) + 0.016 * Math.sin(time * 0.11)
    } else {
      cam.position.set(player.x, eyeY(player), player.z)
      cam.rotation.set(player.pitch, player.yaw, 0, 'YXZ')
    }
    const { x, y, z } = cam.position
    const underwater = wet(this.world.get(Math.floor(x), Math.floor(y), Math.floor(z)))
    const range = menu ? 126 : [45, 73, 107][this.quality]
    if (!menu) this.terrain.update(x, z, range, 5)
    if(this.fires.size){
      const at=Date.now()
      this.flame.material.color.setRGB(1,.92+.08*Math.sin(time*17),.84+.16*Math.cos(time*11))
      for(const [i,f] of this.fires){
        if(at>=f.until)this.showFire(i,0)
        else f.entity.visible=f.entity.position.distanceToSquared(cam.position)<range*range
      }
    }
    const sky = this.sky.material.uniforms
    const elevation = menu ? 0.7 : Math.sin(phase * Math.PI * 2)
    const day = menu ? 1 : clamp(0.44 + elevation * 1.9, 0.047, 1)
    const dusk = menu ? 0.08 : clamp(1 - Math.abs(elevation) * 3.5)
    this.sky.position.copy(cam.position)
    sky.day.value = day
    sky.dusk.value = dusk
    if (menu) sky.sun.value.set(-0.57, 0.246, -1).normalize()
    else
      sky.sun.value
        .set(-Math.cos(phase * 6.283), elevation, -0.42)
        .normalize()
        .multiplyScalar(elevation < 0 ? -1 : 1)
    this.cloud.position.set(x + Math.sin(time * 0.014) * 16, 0, z)
    this.cloud.material.color.setRGB(
      0.12 + 0.93 * day,
      0.14 + 0.86 * day - dusk * 0.18,
      0.21 + 0.75 * day - dusk * 0.23
    )
    this.hemi.intensity = 0.61 + day * 1.7
    this.sun.intensity = day * 2.1
    const fog = this.scene.fog
    fog.color.setRGB(
      0.04 + 0.59 * day + 0.22 * dusk,
      0.08 + 0.78 * day - 0.14 * dusk,
      0.17 + 0.83 * day - 0.26 * dusk
    )
    fog.near = range * (menu ? 0.31 : 0.35)
    fog.far = range * (menu ? 1.31 : 1.03)
    const { sunlight, seconds, lamps } = this.mats.uniforms
    seconds.value = time
    const light = clamp(day, 0.16, 1)
    sunlight.value.set(
      light + 0.085 * dusk,
      light * 0.925 + 0.072 - 0.1 * dusk,
      light * 0.86 + 0.13 - 0.11 * dusk
    )
    this.sky.visible = this.cloud.visible = !underwater
    if (underwater) {
      fog.color.setRGB(0.02, 0.27 * light, 0.42 * light)
      fog.near = 0.5
      fog.far = 17
      this.renderer.setClearColor(fog.color)
      sunlight.value.multiply(new T.Vector3(0.47, 0.86, 1))
    }
    const nearby = []
    for (const c of this.terrain.chunks.values())
      for (const a of c.lights) {
        const d = (a[0] - x) ** 2 + (a[1] - y) ** 2 + (a[2] - z) ** 2
        if (d < 1600) nearby.push([d, a])
      }
    nearby.sort((a, b) => a[0] - b[0])
    lamps.value.forEach((p, i) => p.set(...(nearby[i]?.[1] || [0, -400, 0])))
    this.outline.visible = !!hit && !menu
    if (hit) this.outline.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5)
    cam.updateMatrixWorld()
    for (const [id, p] of this.players) {
      if (!p.pos) {
        p.tag.hidden = true
        continue
      }
      if(p.flashing&&performance.now()>=p.flashUntil){
        for(const [part,mat] of p.flashing)part.material=mat
        p.flashing=null
      }
      const e = p.entity,
        a = p.pos
      const dest = new T.Vector3(a[0], a[1], a[2])
      const moving = e.position.distanceToSquared(dest) > 0.001
      e.position.lerp(dest, 1 - Math.exp(-dt * 15))
      e.rotation.y = a[3]
      e.userData.parts.forEach(
        (limb, j) =>
          (limb.rotation.x = moving ? Math.sin(time * 13) * 0.44 * (j === 0 || j === 3 ? 1 : -1) : 0)
      )
      const d = e.position.distanceTo(cam.position)
      e.visible = d > 0.58 && d < range
      const q = e.position
        .clone()
        .add(new T.Vector3(0, 2.05, 0))
        .project(cam)
      p.tag.hidden = !e.visible || q.z > 1 || q.z < 0 || d > 45
      p.tag.style.left = (q.x + 1) * 50 + '%'
      p.tag.style.top = (1 - q.y) * 50 + '%'
    }
    this.wildlife.forEach((e, i) => {
      const { x, z } = e.userData,
        y = this.world.floor(x, z)
      e.visible = y >= 19 && y < 35
      const jump = Math.max(0, Math.sin(time * 2.5 + i * 3) - 0.77) * 1.25
      e.position.y = y + 1 + jump
      const shadow = e.getObjectByName('contact')
      shadow.position.y = (0.012 - jump) / e.scale.y
      shadow.scale.setScalar(1 - jump * 0.71)
      e.rotation.y += dt * 0.28 * Math.sin(time + i)
    })
    if (!menu) {
      const at=Date.now()+this.faunaClock, uiNow=performance.now()
      for (const {entity, parts, state:a, flash} of this.fauna.values()) {
        const p=animalPose(a,at)
        const show=!p.hidden&&aliveAnimal(a,at)
          && (p.x-x)**2 + (p.z-z)**2 < range**2 && this.validAnimal(p)
        entity.visible=show
        if(!show)continue
        if(a.home)entity.scale.setScalar(p.scale)
        const legBeat=at*(p.kind==='sheep'?0.013:0.018)+p.id*3
        const hop=p.kind==='rabbit'
          ? (p.moving?Math.abs(Math.sin(legBeat*0.8))*0.28:Math.max(0,Math.sin(time*2.3+p.id*3)-0.92)*0.65)
          : (p.moving?Math.abs(Math.sin(legBeat))*0.045:Math.sin(time*2+p.id)*0.01+0.01)
        entity.position.set(p.x,p.y+hop,p.z)
        if(a.home&&a.fed>at)entity.position.y+=.035*Math.abs(Math.sin(time*4))
        const turn=Math.atan2(Math.sin(p.yaw-entity.rotation.y),Math.cos(p.yaw-entity.rotation.y))
        entity.rotation.y+=turn*Math.min(1,dt*8)
        for(const {leg,phase} of entity.userData.legs??[]) leg.rotation.x=p.moving?Math.sin(legBeat)*phase*0.43:0
        entity.getObjectByName('contact').position.y=0.014-hop
        for(const [part,original] of parts)part.material=uiNow<flash?hitInk:original
      }
    }
    this.dust = this.dust.filter((e) => {
      e.userData.speed.y -= dt * 10
      e.position.addScaledVector(e.userData.speed, dt)
      e.rotation.x += dt * 6
      if ((e.userData.life -= dt) <= 0) {
        e.removeFromParent()
        return false
      }
      return true
    })
    this.renderer.render(this.scene, cam)
  }
}
