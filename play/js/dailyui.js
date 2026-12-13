// Daily Pond screens: the intro sheet (today's pond, streak, today's koi), the result card and sharing.
import * as D from './daily.js';
import { dailyGenome } from './koi/sanctuary.js';
import { varietyName, rarity, RARITY_NAMES } from './koi/genetics.js';
import { portrait, fmtWait } from './koi/sanctuaryui.js';

let X; // app services from main.js
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const site = () => (['crazygames', 'poki'].includes(X.platform.name) ? '' : 'koirush.fernpal.com');

export function initDailyUI(services) {
  X = services;
}

const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function today() {
  const day = D.dayIndex();
  return { day, wd: D.weekdayOf(day) };
}

/** Home card text: "🔥 4 · Play" and whether to show a dot. */
export function dailyCardState() {
  const st = X.save.dailyPond;
  const { day } = today();
  const s = D.streakStatus(st, day);
  return { done: s.done, streak: s.streak, unlocked: X.save.level > D.DAILY_UNLOCK };
}

/** Mon..Sun of this week, each marked cleared / today / missed / ahead. */
function weekStrip(st, day, wd) {
  const monday = day - ((wd + 6) % 7);
  let html = '';
  for (let i = 0; i < 7; i++) {
    const d = monday + i;
    const w = D.weekdayOf(d);
    const done = !!st.results[d] || st.last === d;
    const cls = done ? 'done' : d === day ? 'today' : d < day ? 'miss' : '';
    html += `<span class="wk ${cls}"><small>${WEEK[w]}</small><i>${done ? '✓' : ''}</i></span>`;
  }
  return `<div class="week">${html}</div>`;
}

function streakBlock(status, st) {
  const freezes = status.freezes;
  return `<div class="streak-row">
    <div class="flame ${status.streak ? 'lit' : ''}"><span>🔥</span><b>${status.streak}</b><small>day streak</small></div>
    <div class="freezes" title="Streak freezes"><span>${'❄️'.repeat(freezes) || '–'}</span><small>${freezes === 1 ? '1 freeze' : `${freezes} freezes`}</small></div>
    <div class="best"><b>${st.best}</b><small>best</small></div>
  </div>`;
}

/** The Daily Pond sheet. onPlay starts today's pond. */
export function openDailyPond(onPlay) {
  const st = X.save.dailyPond;
  const { day, wd } = today();
  const status = D.streakStatus(st, day);
  X.sound.play('click');
  if (status.done && st.results[day]) return resultSheet(st.results[day]);
  const g = dailyGenome(day, wd);
  const reward = D.dailyCoins(status.streak + 1);
  const notes = [];
  if (status.lost) notes.push(`Your ${status.lost}-day streak ended. Start a new one today!`);
  if (status.covered.some((c) => c.by === 'grace')) notes.push('Weekend grace will keep your streak going.');
  if (status.covered.some((c) => c.by === 'freeze')) notes.push('A streak freeze will cover the day you missed.');
  const m = X.ui.modal({
    title: `Daily Pond #${day}`,
    className: 'sheet daily-pond',
    html: `<p class="dp-sub">${D.dayLabel(day)} · the same pond for every player today</p>
      ${streakBlock(status, st)}
      ${weekStrip(st, day, wd)}
      ${notes.map((n) => `<p class="dp-note">${n}</p>`).join('')}
      <div class="dp-koi"><div class="dp-koi-art"></div><div class="dp-koi-text"><small>Clear it to welcome today's koi</small><b>${varietyName(g)}</b><span class="rarity r${rarity(g)}">${RARITY_NAMES[rarity(g)]}</span></div></div>
      <div class="dp-reward"><span class="coin"></span><b>+${reward.base + reward.milestone}</b>${reward.milestone ? '<small>streak milestone!</small>' : ''}</div>
      <details class="dp-how"><summary>How streaks work</summary><p>Clear the Daily Pond each day to grow your streak. Miss a Saturday or Sunday and one weekend day is forgiven. Every ${D.FREEZE_EVERY} days of streak earns a freeze (hold up to ${D.MAX_FREEZES}) that covers a missed day for you.</p></details>`,
    buttons: [
      { label: "Play today's pond", cls: 'primary shine', icon: 'play', onClick: (close) => { close(); onPlay(); } },
    ],
  });
  m.el.querySelector('.dp-koi-art').append(portrait(g, 120, 64));
  X.track('daily_pond_view', { day, streak: status.streak });
}

/** Copies (or shares) the result text. */
export async function shareResult(text, how) {
  X.haptic('light');
  if (how === 'share' && navigator.share) {
    try {
      await navigator.share({ text });
      X.track('daily_share', { how: 'share' });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;left:0;top:0';
    document.body.append(ta);
    ta.select();
    try {
      ok = document.execCommand('copy');
    } catch {}
    ta.remove();
  }
  X.ui.toast(ok ? 'Result copied. Paste it anywhere!' : 'Copy did not work on this device');
  if (ok) X.track('daily_share', { how: 'copy' });
}

function shareButtons(text) {
  const canShare = !!navigator.share && X.platform.name !== 'crazygames';
  return [
    { label: 'Copy result', cls: 'reward', icon: 'copy', onClick: () => shareResult(text, 'copy') },
    ...(canShare ? [{ label: 'Share', icon: 'share', onClick: () => shareResult(text, 'share') }] : []),
  ];
}

function resultGrid(r) {
  return `<div class="result-card" aria-label="Your result"><pre>${D.shareText(r, '').split('\n').slice(1).join('\n')}</pre></div>`;
}

/** Result of a pond already cleared today, with the countdown to tomorrow's. */
function resultSheet(r) {
  const st = X.save.dailyPond;
  const text = D.shareText(r, site());
  const m = X.ui.modal({
    title: `Daily Pond #${r.day}`,
    className: 'sheet daily-pond',
    html: `<p class="dp-sub">Cleared! Come back tomorrow for a new pond.</p>
      ${streakBlock(D.streakStatus(st, r.day), st)}
      ${resultGrid(r)}
      <p class="dp-next">Next pond in <b class="dp-count">${fmtWait(D.msToTomorrow())}</b></p>`,
    buttons: [...shareButtons(text), { label: 'Close', cls: 'ghost' }],
  });
  const el = m.el.querySelector('.dp-count');
  const t = setInterval(() => (el.isConnected ? (el.textContent = fmtWait(D.msToTomorrow())) : clearInterval(t)), 30000);
}

/**
 * Win screen for the Daily Pond. rec: what recordClear returned; koiEl: optional element showing
 * the koi that joined. onHome / onSanctuary close it.
 */
export function dailyWinModal({ r, rec, coins, koi, starRow, onHome, onSanctuary }) {
  const text = D.shareText(r, site());
  const notes = [];
  if (rec.already) notes.push("You already cleared today's pond. Here is this try's result.");
  if (rec.covered?.some((c) => c.by === 'grace')) notes.push('Weekend grace kept your streak alive.');
  if (rec.covered?.some((c) => c.by === 'freeze')) notes.push('A streak freeze covered a missed day.');
  if (rec.earnedFreeze) notes.push('❄️ You earned a streak freeze!');
  if (rec.milestone) notes.push(`🎉 ${rec.streak}-day milestone!`);
  const m = X.ui.modal({
    title: `Daily Pond #${r.day} cleared!`,
    className: 'win daily-win' + (rec.milestone ? ' big-win' : ''),
    dismissible: false,
    html: `${starRow}
      ${rec.already ? '' : `<div class="dw-streak"><span class="dw-flame">🔥</span><b id="dw-streak">${Math.max(0, rec.streak - 1)}</b><small>day streak</small></div>`}
      ${notes.map((n) => `<p class="dp-note">${n}</p>`).join('')}
      ${coins ? '<div class="reward-coins"><span class="coin"></span><span id="win-coins">+0</span></div>' : ''}
      ${koi ? `<div class="joined"><div class="joined-art"></div><div><b>${esc(koi.name)}</b> joined your sanctuary<small>${varietyName(koi.g)}</small></div></div>` : ''}
      ${resultGrid(r)}`,
    buttons: [
      ...shareButtons(text),
      ...(koi ? [{ label: `Meet ${esc(koi.name)}`, icon: 'pond', onClick: (close) => { close(); onSanctuary(); } }] : []),
      { label: 'Home', cls: 'ghost', icon: 'home', onClick: (close) => { close(); onHome(); } },
    ],
  });
  if (koi) m.el.querySelector('.joined-art').append(portrait(koi.g, 96, 52));
  if (!rec.already) {
    setTimeout(() => {
      const el = m.el.querySelector('#dw-streak');
      if (!el) return;
      el.textContent = rec.streak;
      el.parentElement.classList.add('up');
      X.sound.play('combo', Math.min(4, Math.floor(rec.streak / 7)));
      X.hapticSeq(['medium', 'heavy'], 90);
    }, 900);
  }
  return m;
}
