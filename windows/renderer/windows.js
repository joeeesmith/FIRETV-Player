'use strict';
// Hides the title bar while the window is full screen (F, F11 or a double click on the video).
window.native.on('menu', (cmd, on) => { if (cmd === 'fullscreen') document.body.classList.toggle('full', !!on); });
