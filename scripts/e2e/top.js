const w = require('electron').remote.getCurrentWindow();
w.moveTop();
await sleep(800);
return JSON.stringify({ vis: document.visibilityState, focused: w.isFocused(), hasFocus: document.hasFocus() });
