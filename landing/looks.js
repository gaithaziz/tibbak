// The scripted parts of the looks (looks.css): specialty tabs (look-switch), the live hero screen (look-live) and the
// navy ground toggle (look-navy). Each part does nothing when its class is not on <html>.
const root = document.documentElement;
const has = k => root.classList.contains('look-' + k);

// ---- specialties: one large screen, four tabs (shown only with look-switch; the four boxes stay as the fallback) ----
const sec = document.getElementById('specialties');
const arts = [...sec.querySelectorAll('article.card')];
const names = ['أسنان', 'علاج طبيعي', 'جلدية وتجميل', 'طب عام'];
const spec = document.createElement('div');
spec.className = 'look-spec';
spec.innerHTML = `<div class="look-spec__tabs" role="tablist" aria-label="التخصصات"></div>
  <div class="look-spec__stage"><div class="look-spec__text" role="tabpanel" aria-live="polite"><h3></h3><p></p></div><div class="look-spec__panel"></div></div>`;
sec.querySelector('.section-head').after(spec);
const tabs = spec.querySelector('.look-spec__tabs');
const title = spec.querySelector('h3'), blurb = spec.querySelector('p'), panel = spec.querySelector('.look-spec__panel');
const pick = i => {
  [...tabs.children].forEach((b, k) => { b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1; });
  title.textContent = arts[i].querySelector('h3').textContent;
  blurb.textContent = arts[i].querySelector('p').textContent;
  const mock = arts[i].querySelector('.sp-mock').cloneNode(true);
  mock.classList.add('is-in');
  panel.replaceChildren(mock);
};
names.forEach((n, i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.role = 'tab'; b.textContent = n;
  b.addEventListener('click', () => pick(i));
  b.addEventListener('keydown', e => {
    const d = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0;   // right to left: the left arrow is next
    if (!d) return;
    const k = (i + d + names.length) % names.length;
    pick(k); tabs.children[k].focus(); e.preventDefault();
  });
  tabs.append(b);
});
pick(0);

// ---- the live hero screen (look-live): about 20 seconds that show what the product does ----
//  1. a visit ends and its invoice is collected (the cash box moves)   2. the next patient is called in
//  3. a WhatsApp reminder goes out   4. the patient answers   5. an online booking arrives
const app = document.querySelector('.hero-app');
const media = document.querySelector('.hero__media--ui');
const toast = document.createElement('div');
toast.className = 'look-bubble';
toast.setAttribute('aria-hidden', 'true');
media.append(toast);
const snapshot = app.innerHTML;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const money = new Intl.NumberFormat('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let timers = [], running = false, visible = true, raf = 0;
const later = (ms, fn) => timers.push(setTimeout(fn, ms));
const say = (title, text, wa = false) => {
  toast.className = 'look-bubble' + (wa ? ' is-wa' : '');
  toast.innerHTML = `<b>${title}</b><small>${text}</small>`;
  requestAnimationFrame(() => toast.classList.add('is-in'));
};
const hide = () => toast.classList.remove('is-in');
const setChip = (li, text, cls) => { const c = li.querySelector('.chip'); c.className = 'chip' + (cls ? ' ' + cls : ''); c.textContent = text; };
const setLegend = (done, now, wait, next) => {
  const spans = app.querySelectorAll('.day__legend > span');
  [done, now, wait, next].forEach((n, k) => { const x = spans[k].querySelector('.num'); if (x) x.textContent = n; });
  const bars = app.querySelectorAll('.day__track span');
  bars[0].style.flex = done; bars[1].style.flex = now || 0.001; bars[2].style.flex = wait;
};
const countTo = (el, from, to) => {   // the cash box counts up
  const t0 = performance.now();
  const step = t => {
    const p = Math.min(1, (t - t0) / 800), e = 1 - Math.pow(1 - p, 3);
    el.textContent = money.format(from + (to - from) * e) + ' د.أ';
    if (p < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
};
const cycle = () => {
  if (!running) return;
  const rows = [...app.querySelectorAll('.day__rows li')];
  const cash = app.querySelector('.day__cash b');
  later(1800, () => {   // 1. the session ends and the invoice is collected
    rows[1].classList.remove('is-now'); rows[1].classList.add('is-done'); setChip(rows[1], 'انتهى', '');
    setLegend('٥', '٠', '٢', '٦');
    say('انتهت جلسة عمر القاسم', 'الفاتورة ٣٥٫٠٠ د.أ حُصّلت نقدًا');
    countTo(cash, 245.5, 280.5);
  });
  later(4800, hide);
  later(5200, () => {   // 2. the next patient is called in
    rows[2].classList.add('is-now'); setChip(rows[2], 'مع الطبيب', 'chip--now');
    setLegend('٥', '١', '١', '٦');
    say('الاستقبال يستدعي سارة المومني', 'تدخل الآن إلى د. عمر');
  });
  later(8200, hide);
  later(8600, () => {   // 3. a reminder goes out on WhatsApp
    setChip(rows[4], 'أُرسل التذكير', 'chip--wa');
    say('تذكير على واتساب', 'أُرسل إلى نور العلي لموعد ١١:٠٠', true);
  });
  later(11200, hide);
  later(11600, () => say('نور العلي', 'أكيد، بكون موجودة. شكرًا', true));   // 4. she answers
  later(12500, () => setChip(rows[4], 'أكّد على واتساب', 'chip--wa'));
  later(15000, hide);
  later(15400, () => {   // 5. an online booking arrives
    const li = document.createElement('li');
    li.className = 'is-new';
    li.innerHTML = '<span class="t">١١:٤٥</span><span class="who"><b>هاني بركات</b><small>تنظيف أسنان · د. هبة</small></span><span class="chip">حجز إلكتروني</span>';
    rows[5].after(li);
    setLegend('٥', '١', '١', '٧');
    say('حجز جديد من الإنترنت', 'هاني بركات · ١١:٤٥ · تنظيف أسنان');
  });
  later(18400, hide);
  later(20400, () => { app.style.opacity = '0'; later(260, () => { cancelAnimationFrame(raf); app.innerHTML = snapshot; app.style.opacity = '1'; cycle(); }); });
};
const syncLive = () => {
  const should = has('live') && !reduced.matches && visible && !document.hidden;
  if (should && !running) { running = true; cycle(); }
  if (!should && running) { running = false; timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(raf); hide(); app.innerHTML = snapshot; app.style.opacity = '1'; }
};
new IntersectionObserver(([e]) => { visible = e.isIntersecting; syncLive(); }).observe(media);
document.addEventListener('visibilitychange', syncLive);
reduced.addEventListener('change', syncLive);

// ---- the navy ground (look-navy) uses the kit's inverse ground on the clinic day and the close ----
const footer = document.querySelector('footer.closing');
const apply = () => {
  document.getElementById('day').classList.toggle('ground-inverse', has('navy'));
  footer.classList.toggle('ground-inverse', has('navy'));
  syncLive();
  window.dispatchEvent(new Event('resize'));   // scene.js re-measures the gap after the ground changes
};
new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ['class'] });
document.fonts?.ready.then(() => window.dispatchEvent(new Event('resize')));
apply();
