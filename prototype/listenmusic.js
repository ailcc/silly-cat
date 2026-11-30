// 空闲听歌：电脑空闲到原本该睡着的时候掷硬币——一半概率不睡，戴上耳机听歌。
// 一旦开听就一直听，直到用户动键鼠才摘耳机（和睡觉一样持续，踩奶等其它演出都让路，
// 小奶猫串门不受影响）。听着听着睡着是概率事件：每轮听歌四成概率会在 45–105 秒后
// 闭眼睡过去——不点头、不晃、不打拍子、不冒音符，耳机还挂着；没掷中的这轮一直清醒。
// 动键鼠直接清醒摘耳机。
// 后脚跟着打拍子（hindpaws 会来问 bobbing()，睡着就不拍了）。
// 耳机复用游戏模式的画法：去麦克风、整体放大 1.4 倍。
// 调试：?demo=listen&loop=1（循环演示：戴耳机听 8 秒 → 睡 6 秒 → 醒来再来）；
// &doze=1 跳过 8 秒等待直接睡着（睡一会儿也会醒，继续循环）
(function () {
  'use strict';

  const NOTE_EVERY = 1600;  // ♪ 冒泡间隔
  const BOB_BEAT = 460;     // 点头节拍（hindpaws 的打拍子也用这个数）
  const LISTEN_CHANCE = 0.35; // 每个空闲期掷一次签，约三分之一听歌（2026-11-28 前是一半，戴得太频繁）
  const DOZE_CHANCE = 0.3;  // 一轮听歌最后睡着的概率
  const DOZE_MIN = 45000;   // 听够这么久才可能睡着
  const DOZE_MAX = 105000;  // 睡着的上限
  const DOZE_DEMO = 8000;   // demo 模式固定 8 秒必睡，方便看效果

  function create(ctx, opts = {}) {
    const { S, STATES } = ctx;
    const demo = opts.demo && opts.demo.name === 'listen' ? opts.demo : null;
    const A = { enabled: true, on: false, decidedFor: -1, nextNote: 0, noteAlt: false, doze: false, willDoze: false, dozeAt: 0, dozeUntil: 0 };

    // 耳机：复用游戏模式模板（去麦克风），挂在头组里。摆放参数（每皮肤一套：锚点 + 缩放）
    // 来自 decor-fit.js 的 headphone 项；decor-fit.js 缺席时回退猫基准（1.35 倍）。
    const phoneFit = () => {
      const p = (window.SillyDecorFit && window.SillyDecorFit.get && window.SillyDecorFit.get('headphone')) ||
        { x: 400, y: 100, scale: 1.35 };
      return `translate(${p.x} ${p.y}) scale(${p.scale}) translate(-400 -100)`;
    };
    document.getElementById('cat-head').insertAdjacentHTML('beforeend',
      `<g transform="${phoneFit()}">${
        window.SillyGameModeEgg.headphoneSVG('listen-phones', false)}</g>`);
    const phones = document.getElementById('listen-phones');
    if (!phones) return {}; // 插入失败就整个不启用
    const fitPhones = () => {
      const g = phones.parentElement;
      if (g) g.setAttribute('transform', phoneFit());
    };
    window.addEventListener('silly:species', fitPhones);

    const gaming = () => !!(window.SillyGameMode && window.SillyGameMode.active && window.SillyGameMode.active());
    // 用户自己在听歌（usermusic 模式）时猫已经戴着耳机了，猫自己的空闲听歌不掺和
    const userMusic = () => !!(window.SillyUserMusic && window.SillyUserMusic.active && window.SillyUserMusic.active());
    window.SillyListenMusic = { create, listening: () => A.on, bobbing: () => A.on && !A.doze, dozing: () => A.on && A.doze };

    function pose(now, dt, rm, P) {
      const idleEnough = demo ? true : now - S.lastInput >= S.sleepMs;
      if (A.on && (!A.enabled || !idleEnough || gaming() || userMusic())) { A.on = false; A.doze = false; A.willDoze = false; }
      if (!A.on && A.enabled && !gaming() && !userMusic() && idleEnough && !S.pet) {
        // 每个空闲期只掷一次签（以 lastInput 为期号）；掷中 LISTEN_CHANCE 概率听歌
        if (demo || A.decidedFor !== S.lastInput) {
          A.decidedFor = S.lastInput;
          if (demo || Math.random() < LISTEN_CHANCE) {
            A.on = true;
            window.SillyHeadphoneColor?.onWear?.(); // 随机配色：戴上时才换色，戴着期间不变
            // 这轮听歌只有 DOZE_CHANCE 概率最后听着睡着（demo 必睡，8 秒；&doze=1 直接睡着）；
            // 没掷中的就一直清醒听到有输入
            A.doze = false;
            A.willDoze = demo || Math.random() < DOZE_CHANCE;
            A.dozeAt = now + (demo ? (demo.doze ? 100 : DOZE_DEMO) : DOZE_MIN + Math.random() * (DOZE_MAX - DOZE_MIN));
          }
        }
      }
      phones.style.display = A.on ? '' : 'none';
      if (A.on) fitPhones(); // 同物种换毛色（切皮肤）也重摆一次耳机；只是设一个 transform，开销可忽略
      if (!A.on) return;

      // 这轮掷中了才睡：正常闭眼（闭眼弧线，跟真睡着一个样），不再点头晃身、
      // 不再冒音符，后脚也不打拍子（bobbing=false）。
      // demo 循环：睡 6 秒后摘耳机醒过来，重新进入听歌——完整演出一遍又一遍。
      if (A.willDoze && now >= A.dozeAt && !A.doze) { A.doze = true; A.dozeUntil = now + (demo ? 6000 : 1e12); }
      if (demo && A.doze && now >= A.dozeUntil) { A.on = false; A.doze = false; A.willDoze = false; }
      if (A.doze) { P.eyesClosed = true; return; }

      // 听歌姿态：跟着节拍点头 + 身子轻晃 + 半眯眼享受 + 尾巴加大摆幅
      const beat = Math.sin((now % BOB_BEAT) / BOB_BEAT * Math.PI * 2);
      P.headY += 3 * beat;
      P.headRot += 2.2 * beat;
      P.bodyRot += 1.5 * Math.sin(now / (BOB_BEAT * 2) * Math.PI * 2);
      P.lidMin = Math.max(P.lidMin, 0.35);
      P.tailAmp = (P.tailAmp ?? 9) + 5;
      P.tailSpeed += 0.008;

      // 头顶两边轮流冒音符
      if (now >= A.nextNote) {
        A.noteAlt = !A.noteAlt;
        ctx.fx.spawn(A.noteAlt ? '♪' : '♫', (A.noteAlt ? 502 : 298) + (ctx.kb.petShift || 0), 148, '', now);
        A.nextNote = now + NOTE_EVERY;
      }
    }

    // 听歌时不许睡着：把睡眠状态压回清醒（睡着的话呼吸/ZZZ/趴键盘就全来了）
    function overrideState(now) {
      if (A.on && !S.pet) return STATES.AWAKE;
      return null;
    }

    function setEnabled(on) { A.enabled = !!on; if (!on) A.on = false; }

    return {
      pose, overrideState, setEnabled,
      debugProps: { listen: () => (A.on ? 'on' : 'off') },
    };
  }

  window.SillyListenMusic = { create };
})();
