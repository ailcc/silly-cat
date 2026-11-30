// 用户听歌模式：Rust 后台每秒问一次系统「现在有没有音乐软件真的在播放」（只看电平，
// 不录音、不读内容），持续放歌 3 秒猫就戴上耳机陪着；静音或暂停 8 秒才摘下来。
// 2026-11-28 起是音乐软件白名单：只有网易云/QQ音乐/Spotify 等在播放才算，
// 浏览器、IDE 等其它软件出声不算（白名单在 media_mac.rs / media_win.rs）。
// 期间猫一切照常：打字、玩彩蛋都正常，耳机只是个挂着的外观；猫睡觉时也戴着
// （听着主人的歌睡着，合理）。醒着时跟着节拍摇头晃脑（点头 + 身子轻晃 +
// 后脚打拍子），音符从耳机两侧冒：每 2–6 拍一个、偶尔冒一对（像副歌重音）
// ——不匀速狂漂；睡着时不摇也不冒（睡着的语言是 ZZZ）。音符出生点跟着
// 各皮肤的耳机锚点走，猫狗皮肤都适配。
// 节拍是真检测出来的：Rust 截系统输出现场估每首歌的 BPM（beat_detect.rs），
// 事件里带 beat_ms，猫点头/后脚都锁这个节拍；没检测出来（或平台不支持）
// 就用默认 460ms。换 BPM 时相位连续过渡，不会跳拍。
// 入睡延后（2026-11-29）：音乐播放期间猫不按常规 20 秒睡——无输入满
// LISTEN_MIN_MS 才有资格睡，之后每隔 2–5 分钟掷一次 DOZE_CHANCE 的签，
// 掷中才睡（不是 100% 睡，也不会永远清醒）；期间压着清醒继续摇头陪听。
// 音乐停 8 秒摘耳机后恢复常规入睡时长。睡着后耳机照戴。
// 游戏模式优先：游戏耳机带麦克风，游戏进行中这边让路。
// 猫自己的空闲听歌（listenmusic）在用户听歌时不掺和——耳机已经戴着了，不用再演一遍。
// 网页版没有音频检测，这个模块不启用。
(function () {
  'use strict';

  function create(ctx) {
    const T = window.__TAURI__;
    if (!T || !window.SillyGameModeEgg) return {};
    const { S, STATES, fx } = ctx;
    const DEFAULT_BEAT = 460; // 没检测出节拍时的兜底（和空闲听歌一致）
    // 入睡延后：陪听至少 LISTEN_MIN_MS（无输入起算）才有资格睡，之后每隔
    // 2–5 分钟掷一次 DOZE_CHANCE 的签，掷中才睡（与猫自己空闲听歌的概率一致）
    const LISTEN_MIN_MS = 5 * 60 * 1000;
    const DOZE_CHANCE = 0.3;
    const DOZE_RETRY = [120000, 300000];
    const A = { on: false, enabled: true, nextNote: 0, noteAlt: false, beatMs: DEFAULT_BEAT, t0: 0,
      idleFor: -1, dozeNext: 0 };
    // 拍点相位：以 A.t0 为锚点、A.beatMs 为周期；换 BPM 时调锚点让相位连续，不跳拍
    const phase = (now) => ((now - A.t0) % A.beatMs) / A.beatMs;
    const beatTap = (now) => bobbing() && phase(now) < 0.5;
    function setBeat(b) {
      if (b && b >= 200 && b <= 1500 && b !== A.beatMs) {
        const now = performance.now();
        const p = phase(now);
        A.t0 = now - p * b;
        A.beatMs = b;
      }
    }

    // 耳机摆放参数（每皮肤一套：锚点 + 缩放）来自 decor-fit.js；缺席时回退猫基准（1.35 倍）
    const phoneFit = () => {
      const p = (window.SillyDecorFit && window.SillyDecorFit.get && window.SillyDecorFit.get('headphone')) ||
        { x: 400, y: 100, scale: 1.35 };
      return `translate(${p.x} ${p.y}) scale(${p.scale}) translate(-400 -100)`;
    };
    // 耳机：复用游戏模式模板（去麦克风），和空闲听歌的耳机同款同位
    document.getElementById('cat-head').insertAdjacentHTML('beforeend',
      `<g transform="${phoneFit()}">${
        window.SillyGameModeEgg.headphoneSVG('user-phones', false)}</g>`);
    const phones = document.getElementById('user-phones');
    if (!phones) return {};
    const fitPhones = () => {
      const g = phones.parentElement;
      if (g) g.setAttribute('transform', phoneFit());
    };
    window.addEventListener('silly:species', fitPhones);

    const gaming = () => !!(window.SillyGameMode && window.SillyGameMode.active && window.SillyGameMode.active());
    // 醒着且真的在放歌才算「跟着音乐摇摆」：后脚打拍子（hindpaws）和点头共用这个开关
    const bobbing = () => A.on && A.enabled && !gaming() && S.state === STATES.AWAKE;

    // 用户听歌期间的入睡闸门：返回 true = 允许走常规睡眠状态机。
    // 没到陪听时长（或这轮还没掷中）时压着清醒，猫继续摇头听歌。
    function allowSleep(now) {
      if (!A.on || gaming()) { A.idleFor = -1; return true; } // 没戴耳机/打游戏：不掺和，顺便重置掷签
      if (A.idleFor !== S.lastInput) { A.idleFor = S.lastInput; A.dozeNext = LISTEN_MIN_MS; }
      if (A.dozeNext < 0) return true; // 这轮已掷中：放行，睡着后也一直保持
      const idle = now - S.lastInput;
      if (idle < A.dozeNext) return false; // 还没听够：继续清醒陪听
      if (Math.random() < DOZE_CHANCE) { A.dozeNext = -1; return true; }
      // 这轮没掷中：隔 2–5 分钟再掷一次（听着听着总会困，但不确定何时）
      A.dozeNext = idle + DOZE_RETRY[0] + Math.random() * (DOZE_RETRY[1] - DOZE_RETRY[0]);
      return false;
    }
    window.SillyUserMusic = { create, active: () => A.on, bobbing, beatTap };

    // 音符出生点：耳机两侧上方（各皮肤锚点/缩放来自 decor-fit，猫基准 1.35 倍时
    // 就是老位置 298/502, y≈148），保证猫狗各皮肤都冒在头旁边而不是固定坐标
    function noteSpot(side) {
      const p = (window.SillyDecorFit && window.SillyDecorFit.get && window.SillyDecorFit.get('headphone')) ||
        { x: 400, y: 100, scale: 1.35 };
      const k = p.scale / 1.35;
      return { x: p.x + side * 102 * k, y: p.y + 48 * k };
    }

    function pose(now, dt, rm, P) {
      const on = A.on && A.enabled && !gaming();
      phones.style.display = on ? '' : 'none';
      if (on) fitPhones(); // 同物种换毛色（切皮肤）也重摆一次耳机
      // 睡着时不摇摆也不冒音符（ZZZ 才是睡着的语言）；中断时清掉计时，恢复后第一帧就接上
      if (!bobbing()) { A.nextNote = 0; return; }

      // 跟着节拍摇头晃脑：点头 + 身子轻晃 + 半眯眼享受 + 尾巴加大摆幅（与空闲听歌同款手感）。
      // 节拍是 Rust 现场估的（每首歌不一样），周期变了锚点已调好、相位连续
      const beat = Math.sin(phase(now) * Math.PI * 2);
      P.headY += 3 * beat;
      P.headRot += 2.2 * beat;
      P.bodyRot += 1.5 * Math.sin((now - A.t0) / (A.beatMs * 2) * Math.PI * 2);
      P.lidMin = Math.max(P.lidMin, 0.35);
      P.tailAmp = (P.tailAmp ?? 9) + 5;
      P.tailSpeed += 0.008;

      // 每 2–6 拍冒一个音符，四分之一概率成对冒（像一句重音）
      if (now >= A.nextNote) {
        A.noteAlt = !A.noteAlt;
        const spot = noteSpot(A.noteAlt ? -1 : 1);
        const jitter = (n) => n + Math.random() * 36 - 18;
        fx.spawn(A.noteAlt ? '♪' : '♫', jitter(spot.x + (ctx.kb.petShift || 0)), jitter(spot.y), '', now);
        if (Math.random() < 0.25) {
          const other = noteSpot(A.noteAlt ? 1 : -1);
          fx.spawn(A.noteAlt ? '♫' : '♪', jitter(other.x + (ctx.kb.petShift || 0)), jitter(other.y), '', now);
        }
        A.nextNote = now + A.beatMs * (2 + Math.floor(Math.random() * 5));
      }
    }

    // 听歌陪听期间压着清醒（摇头演出都在 AWAKE 才有）；掷中签后放行走常规入睡。
    // 已经睡着时直接放行：音乐中断又恢复不能把猫摇醒，醒来只能靠真实输入。
    function overrideState(now) {
      if (!A.on || gaming() || S.pet) return null;
      if (S.state === STATES.ASLEEP) return null;
      return allowSleep(now) ? null : STATES.AWAKE;
    }

    // 设置里「电脑出声时戴耳机」的开关：关掉后 Rust 停止采样，耳机也不再冒出来
    function setEnabled(on) {
      A.enabled = !!on;
      if (!A.enabled) A.on = false;
      T.core.invoke('set_user_music_enabled', { enabled: A.enabled }).catch(() => {});
    }

    // 初始状态问一次（猫启动前电脑可能已经在放歌），之后靠事件增量更新；
    // 从「没戴」变「戴上」的那一刻掷随机配色（戴着期间不变）。
    // 事件带 beat_ms：Rust 现场估的节拍，没检测出来（0）就保持默认 460
    T.event.listen('silly:user-music', (ev) => {
      const p = ev.payload || {};
      const next = !!p.active;
      if (next && !A.on) window.SillyHeadphoneColor?.onWear?.();
      A.on = next;
      setBeat(p.beat_ms);
      if (!next) A.beatMs = DEFAULT_BEAT;
    });
    T.core.invoke('user_music_active').then((v) => {
      if (v && !A.on) window.SillyHeadphoneColor?.onWear?.();
      A.on = !!v;
    }).catch(() => {});

    return { pose, overrideState, setEnabled, debugProps: { userMusic: () => (A.on ? 'on' : 'off') } };
  }

  window.SillyUserMusic = { create };
})();
