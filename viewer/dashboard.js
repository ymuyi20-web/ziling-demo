'use strict';
const shell = document.querySelector('#scene-shell');
const panel = document.querySelector('#view-panel');
const menu = document.querySelector('#view-panel-toggle');
const full = document.querySelector('#view-fullscreen');
function showPanel(show) {
  panel.hidden = !show;
  menu.setAttribute('aria-expanded', String(show));
  document.dispatchEvent(new Event('ziling-controls-layout'));
}
showPanel(false);
menu.addEventListener('click', () => showPanel(panel.hidden));
function fullState() {
  const active = document.fullscreenElement === shell;
  full.setAttribute('aria-pressed', String(active));
  full.textContent = active ? '退出全屏' : '⛶ 全屏';
}
document.addEventListener('fullscreenchange', fullState);
full.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement === shell) await document.exitFullscreen();
    else await shell.requestFullscreen();
  } catch (error) {
    full.textContent = '全屏不可用';
    full.title = '请在电脑 Chrome 或 Edge 打开预览。';
  }
});
document.addEventListener('click', (event) => {
  const view = event.target.closest('button[data-view]');
  if (view && (view.dataset.view === '入口视角' || (innerWidth < 580 && view.dataset.view !== '办公区内部总览'))) showPanel(false);
  if (event.target.id === 'start-roam') showPanel(false);
});
