// The look switches, shown only with ?lab on the page address (index.html loads this file then).
// It only turns the look-* classes on <html> on and off; looks.js and looks.css do the rest.
const LOOKS = [
  ['navy',   'أرضية كحلية', 'يوم العيادة والخاتمة على لون الشعار، مع علامة المجلد'],
  ['brand',  'لون الشعار أوضح', 'لوحة الشاشة في الأعلى كحلية، والخطة المتقدمة كحلية، وخلفيات أبرد'],
  ['live',   'شاشة حية في الأعلى', 'مريض ينتقل من الانتظار إلى الطبيب، ورد واتساب يصل'],
  ['switch', 'تبويبات للتخصصات', 'شاشة كبيرة واحدة بدل أربعة صناديق'],
  ['trust',  'شريط حقائق', 'أربع ميزات حقيقية تحت الشاشة الأولى'],
];
const PRESETS = { 'الحالي': [], 'اللوني': ['navy', 'brand'], 'الحي': ['live', 'switch', 'trust'], 'الكل': LOOKS.map(l => l[0]) };
const root = document.documentElement;

const panel = document.createElement('details');
panel.className = 'lab';
panel.open = innerWidth > 639;
panel.innerHTML = `<summary>تجربة التصميم</summary><div class="lab__body">
  ${LOOKS.map(([k, t, d]) => `<label><input type="checkbox" value="${k}"><span><b>${t}</b><small>${d}</small></span></label>`).join('')}
  <div class="lab__presets">${Object.keys(PRESETS).map(p => `<button type="button" data-p="${p}">${p}</button>`).join('')}</div></div>`;
const sync = () => panel.querySelectorAll('input[type=checkbox]').forEach(i => { i.checked = root.classList.contains('look-' + i.value); });
panel.addEventListener('change', e => root.classList.toggle('look-' + e.target.value, e.target.checked));
panel.addEventListener('click', e => {
  const p = e.target.dataset?.p;
  if (p) LOOKS.forEach(([k]) => root.classList.toggle('look-' + k, PRESETS[p].includes(k)));
  sync();
});
document.body.append(panel);
sync();
