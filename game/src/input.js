// Keyboard and mouse, with input buffering: a dash pressed a moment before it
// is ready is queued and fires the instant the cooldown ends, and held fire
// keeps shooting, so controls answer in the same frame the player expects.
//
// The canvas reports mouse position in CSS pixels; the game converts to world
// coordinates with the camera, so aiming stays true while the camera moves.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESTART = 8;

/** How long a dash press stays queued, in seconds. */
const DASH_BUFFER = 0.18;

export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, down: false };
  let actions = 0;
  let dashQueuedAt = -Infinity;
  let now = 0;

  function keyName(event) {
    return event.code;
  }

  function onKeyDown(event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    if (event.repeat) return;
    keys.add(keyName(event));
    if (event.code === 'Space' || event.code === 'Enter') actions |= ACTION_CONFIRM;
    if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
    if (event.code === 'KeyM') actions |= ACTION_MUTE;
    if (event.code === 'KeyR') actions |= ACTION_RESTART;
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') dashQueuedAt = now;
  }

  function onKeyUp(event) {
    keys.delete(keyName(event));
  }

  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
  }

  function onMouseDown(event) {
    onMouseMove(event);
    if (event.button === 0) mouse.down = true;
    if (event.button === 2) dashQueuedAt = now;
  }

  function onMouseUp(event) {
    if (event.button === 0) mouse.down = false;
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  function onBlur() {
    keys.clear();
    mouse.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('contextmenu', onContextMenu);

  return {
    /** Advance the input clock (call once per frame with the frame time). */
    tick(time) {
      now = time;
    },
    /** -1..1 movement on each axis from WASD or the arrow keys. */
    move() {
      let x = 0;
      let y = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
      if (x !== 0 && y !== 0) {
        x *= Math.SQRT1_2;
        y *= Math.SQRT1_2;
      }
      return { x, y };
    },
    /** Mouse position in canvas pixels. */
    aim() {
      return { x: mouse.x, y: mouse.y };
    },
    /** True while the fire button (mouse or Space) is held. */
    firing() {
      return mouse.down || keys.has('Space');
    },
    /** True once when a buffered dash press is still fresh; consumes the queue. */
    takeDash() {
      if (now - dashQueuedAt <= DASH_BUFFER) {
        dashQueuedAt = -Infinity;
        return true;
      }
      return false;
    },
    /** Edge-triggered actions since the last call (confirm, pause, mute, restart). */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
