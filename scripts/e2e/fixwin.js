const stray = activeDocument === document ? [] : [...activeDocument.querySelectorAll('.modal-container')];
for (const m of stray) m.querySelector('.modal-close-button')?.click();
await sleep(300);
const left = activeDocument === document ? 0 : activeDocument.querySelectorAll('.modal-container').length;
window.activeWindow = window;
window.activeDocument = document;
return JSON.stringify({ closed: stray.length, left, nowActiveIsMain: activeDocument === document });
