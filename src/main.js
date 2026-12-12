const boot = document.getElementById('boot');
const status = document.getElementById('boot-status');
const progress = document.getElementById('boot-progress');
const percent = document.getElementById('boot-percent');

function loadStyles(report) {
  const fragment = document.getElementById('game-styles').content;
  const links = [...fragment.querySelectorAll('link')];
  let loaded = 0;
  const ready = links.map(link => new Promise((resolve, reject) => {
    link.onload = () => {
      report(++loaded / links.length);
      resolve();
    };
    link.onerror = () => reject(new Error('无法加载 ' + link.href));
  }));
  document.head.append(fragment);
  return Promise.all(ready);
}

async function start() {
  // Each subsystem is one step. Parallel imports share the browser's module cache.
  const game = import('./ui/browser-entry.js');
  const steps = [
    ['加载界面', loadStyles],
    ['读取装备数据', () => import('./catalog.js')],
    ['加载星图与航行系统', () => import('./voyage.js')],
    ['加载战斗系统', () => import('./combat.js')],
    ['连接舰载系统', () => game],
  ];
  const completion = steps.map(() => 0);
  function report(index, fraction) {
    if (boot.classList.contains('failed')) return;
    completion[index] = fraction;
    const pending = completion.findIndex(value => value < 1);
    progress.value = Math.floor(100 * completion.reduce((a, b) => a + b, 0) / steps.length);
    percent.textContent = progress.value + '%';
    status.textContent = pending < 0 ? '正在读取本地存档…' : '正在' + steps[pending][0] + '…';
  }
  report(0, 0);
  await Promise.all(steps.map(async ([, load], index) => {
    await load(fraction => report(index, fraction));
    report(index, 1);
  }));
  const { mountBrowserGame } = await game;
  mountBrowserGame({ document, window });
  boot.remove();
}

start().catch(error => {
  boot.classList.add('failed');
  status.textContent = '加载失败，请检查网络后重试。';
  console.error('游戏启动失败', error);
});
