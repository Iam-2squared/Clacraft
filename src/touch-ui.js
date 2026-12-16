// The game surface uses pointer events. Let native text fields keep the
// operating system's own selection, Paste, and editing controls.
const textFields = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
const surfaces = '#viewport, #hud, #labels, #notice, #shade, #home'
const playSurface = '#viewport, #labels, #notice, #hud'
const controls = 'button, a, [role="button"]'
const closest = (target, selector) => target?.closest?.(selector)

export function bindTouchUi(doc) {
  const nativeMenu = event => {
    if (!closest(event.target, textFields) && closest(event.target, surfaces)) event.preventDefault()
  }
  for (const type of ['contextmenu', 'selectstart', 'dragstart'])
    doc.addEventListener(type, nativeMenu, {capture:true})

  doc.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !closest(event.target, playSurface) || closest(event.target, textFields)) return
    // A previously focused chat/login field must not open the iOS edit menu on the canvas.
    if (closest(doc.activeElement, textFields)) doc.activeElement.blur()
  }, {capture:true})
  doc.addEventListener('touchstart', event => {
    if (!event.cancelable || !closest(event.target, playSurface) || closest(event.target, textFields + ', ' + controls)) return
    // The canvas/joystick listens to pointer events, not synthetic mouse events.
    event.preventDefault()
  }, {capture:true,passive:false})
}
