import test from 'node:test'
import assert from 'node:assert/strict'
import { bindTouchUi } from '../src/touch-ui.js'

function fixture() {
  const listeners = new Map()
  const doc = { activeElement: null, addEventListener(type, fn, options) { listeners.set(type, {fn,options}) } }
  bindTouchUi(doc)
  const target = (id, node = '') => ({
    closest(selector) {
      return selector.split(',').map(s=>s.trim()).some(s=>s===id||s===node) ? this : null
    }
  })
  const send = (type, t, fields = {}) => {
    let prevented=false
    listeners.get(type).fn({target:t,pointerType:'touch',cancelable:true,preventDefault() { prevented=true }, ...fields})
    return prevented
  }
  return {doc,target,send,listeners}
}

test('suppress context menu, selection and drag on the game UI, not text inputs',()=>{
  const {send,target}=fixture()
  for(const t of ['contextmenu','selectstart','dragstart']) {
    assert.equal(send(t,target('#hud')),true)
    assert.equal(send(t,target('#shade','input')),false)
    assert.equal(send(t,target('#chat','input')),false)
    assert.equal(send(t,target('#outside')),false)
  }
})
test('a touch on the canvas dismisses stale editing focus without canceling pointer controls',()=>{
  const {doc,send,target,listeners}=fixture()
  let blurred=false
  doc.activeElement=Object.assign(target('#chat','input'),{blur(){blurred=true}})
  assert.equal(send('pointerdown',target('#chat','input')),false)
  assert.equal(blurred,false)
  assert.equal(send('pointerdown',target('#viewport')),false)
  assert.equal(blurred,true)
  assert.equal(listeners.get('touchstart').options.passive,false)
  assert.equal(send('touchstart',target('#viewport')),true)
  assert.equal(send('touchstart',target('#hud','button')),false)
  assert.equal(send('touchstart',target('#chat','input')),false)
})
