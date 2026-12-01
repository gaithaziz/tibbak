// The lead form asks one group of fields at a time (form[data-steps] > fieldset.form__step), then
// opens WhatsApp with the answers typed as a message to the number in the form's action; the visitor
// presses Send there. Without script every group shows and the form opens the same chat, empty.
const form = document.querySelector('form[data-steps]');
if (form) {
  const steps = [...form.querySelectorAll('.form__step')];
  const label = form.querySelector('[data-step-label]');
  const track = form.querySelector('.form__track');
  const nav = form.querySelector('.form__nav');
  const prev = form.querySelector('[data-step-prev]');
  const next = form.querySelector('[data-step-next]');
  const submitRow = form.querySelector('[data-step-submit]');
  const digits = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const fieldsOf = step => [...step.querySelectorAll('input, select, textarea')];
  let at = 0;

  const show = (i, { focus = true } = {}) => {
    at = i;
    steps.forEach((s, k) => {
      s.hidden = k !== i;
      s.classList.toggle('is-in', k === i && focus);
    });
    const last = i === steps.length - 1;
    prev.hidden = i === 0;
    next.hidden = last;
    nav.hidden = false;
    submitRow.hidden = !last;
    if (label) label.textContent = `الخطوة ${digits(i + 1)} من ${digits(steps.length)}`;
    if (track) track.style.setProperty('--p', String((i + 1) / steps.length));
    if (focus) fieldsOf(steps[i])[0]?.focus();
  };

  // the same check and wording system.js uses: the reason under the field, aria-invalid, focus on the first
  const check = el => {
    const err = document.getElementById((el.getAttribute('aria-describedby') || '').split(/\s+/)[0]);
    if (el.checkValidity()) { el.removeAttribute('aria-invalid'); if (err) err.hidden = true; return true; }
    el.setAttribute('aria-invalid', 'true');
    if (err) err.hidden = false;
    return false;
  };

  next.addEventListener('click', () => {
    const bad = fieldsOf(steps[at]).filter(el => !check(el));
    if (bad.length) { bad[0].focus(); return; }
    show(at + 1);
  });
  prev.addEventListener('click', () => show(at - 1));

  // Enter in a field of an early group goes to the next group instead of sending
  form.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.target.matches('textarea, button') || at === steps.length - 1) return;
    e.preventDefault();
    next.click();
  });

  const say = text => { const s = form.querySelector('[data-form-status]'); if (s) s.textContent = text; };
  const valueOf = name => form.elements[name]?.value.trim() || '';

  // on submit (before system.js): a field left wrong in an earlier group opens that group; when all is
  // right, WhatsApp opens with the message and the kit's handler is skipped
  form.addEventListener('submit', e => {
    const i = steps.findIndex(s => fieldsOf(s).some(el => !el.checkValidity()));
    if (i !== -1) { if (i !== at) show(i, { focus: false }); return; }
    e.preventDefault();
    e.stopImmediatePropagation();
    fieldsOf(form).forEach(check);
    const number = new URL(form.action, location.href).pathname.replace(/\D/g, '');   // the number in action, the one place it is set
    if (!number) { say('لم يُضبط رقم واتساب لهذا النموذج بعد.'); return; }
    const text = [
      'مرحبًا طبّ ديسك، أريد تسجيل عيادتي.',
      `العيادة: ${valueOf('clinic')}`,
      `التخصص: ${valueOf('specialty')}`,
      `المدينة: ${valueOf('city')}`,
      `عدد الأطباء والمعالجين: ${valueOf('practitioners')}`,
      `الاسم: ${valueOf('name')}`,
    ].join('\n');
    const url = `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
    const win = window.open(url, '_blank');
    if (win) win.opener = null; else location.href = url;
    say('فتحنا واتساب برسالة جاهزة. اضغط «إرسال» هناك لتصلنا.');
  }, true);
  form.addEventListener('reset', () => show(0, { focus: false }));

  form.classList.add('is-stepped');
  show(0, { focus: false });
}
