// 小账本：累计按了多少个键、发飙几次、推了几次杯子，另记一份「当天」的数
// （跨天自动归零）。存在 localStorage 里，网页版和桌面版（WebView）都适用；
// 设置窗口里展示（累计 + 当天两行）、可清零；气泡吐槽只念当天的。
// 全局 API 在载入即挂到 window.SillyStats；create(ctx) 是给主画面的计数模块。
(function () {
  'use strict';

  const KEY = 'sillycat-stats-v1';
  let data = { keys: 0, rage: 0, push: 0, day: '', today: { keys: 0, rage: 0, push: 0 } };
  try { data = Object.assign(data, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* 坏了就从头记 */ }
  if (!data.today) data.today = { keys: 0, rage: 0, push: 0 };

  let dirty = false;
  function save() {
    dirty = false;
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* 隐私模式下存不了就算了 */ }
  }
  // 跨天归零：日期变了就把当天那份清掉重新记（读、写前都查，设置页开着过夜也能翻篇）
  function rollIfNeeded() {
    const d = new Date();
    const t = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if (data.day !== t) { data.day = t; data.today = { keys: 0, rage: 0, push: 0 }; dirty = true; }
  }
  rollIfNeeded();
  function add(name, n) {
    rollIfNeeded();
    data[name] = (data[name] || 0) + n;
    data.today[name] = (data.today[name] || 0) + n;
    dirty = true;
    // 节流：连续打字时不每键都写盘，3 秒写一次
    if (!add.timer) add.timer = setTimeout(() => { add.timer = 0; save(); }, 3000);
  }
  window.addEventListener('pagehide', () => { if (dirty) save(); });

  // 双窗口竞态：设置窗口清零（或另一边写数）后，主窗口内存里还是旧值，
  // 下次节流保存会把旧值写回去、清零就丢了。storage 事件只在「别的窗口」
  // 写入时触发（自己写不触发），收到就把内存数据对齐到最新存档。
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    try {
      data = Object.assign({ keys: 0, rage: 0, push: 0, day: '', today: { keys: 0, rage: 0, push: 0 } }, JSON.parse(e.newValue || '{}'));
    } catch (err) { return; } // 存档坏了不动内存这份
    if (!data.today) data.today = { keys: 0, rage: 0, push: 0 };
    // 以远端为准：节流窗口内还没写盘的少量增量认了，别再定时写回旧值
    dirty = false;
    if (add.timer) { clearTimeout(add.timer); add.timer = 0; }
  });

  const api = {
    get: () => {
      rollIfNeeded();
      return { keys: data.keys || 0, rage: data.rage || 0, push: data.push || 0, today: { keys: data.today.keys || 0, rage: data.today.rage || 0, push: data.today.push || 0 } };
    },
    addKey(n = 1) { add('keys', n); },
    addRage() { add('rage', 1); },
    addPush() { add('push', 1); },
    reset() { data = { keys: 0, rage: 0, push: 0, day: '', today: { keys: 0, rage: 0, push: 0 } }; rollIfNeeded(); save(); },

    // 主画面模块：每个落下的键计一次
    create(ctx) {
      return {
        afterKeyDown(code, now) { api.addKey(); },
        debugProps: { stats: () => api.get().keys },
      };
    },
  };
  window.SillyStats = api;
})();
