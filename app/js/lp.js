/* Formularze na stronie głównej i ofertach. */
document.querySelectorAll('form.lp-form, #contact-form').forEach(function (form) {
  const button = form.querySelector('[type=submit]');
  const msg = form.querySelector('.form-msg');
  const phone = form.elements.phone;
  const email = form.elements.email;
  phone.maxLength = 40;
  form.elements.name.maxLength = 80;
  if (email) email.maxLength = 254;
  if (form.elements.message) form.elements.message.maxLength = 1000;
  form.addEventListener('submit',async function (e) {
    e.preventDefault();
    if (button.disabled) return;
    const en = document.documentElement.lang === 'en';
    const body = Object.fromEntries(new FormData(form));
    const validPhone = /^\+?\d{7,15}$/.test(phone.value.replace(/[\s()-]/g,''));
    const invalid = !body.name.trim() ? form.elements.name : !validPhone ? phone :
      email && !email.validity.valid ? email : null;
    msg.className = 'form-msg error';
    if (invalid) {
      if (invalid.closest('details')) invalid.closest('details').open = true;
      invalid.focus();
      msg.textContent = en ? 'Check your name, phone number and optional email.' : 'Sprawdź imię, numer telefonu i opcjonalny adres e-mail.';
      return;
    }
    msg.className = 'form-msg';
    const original = button.innerHTML;
    button.disabled = true;
    button.textContent = en ? 'Saving…' : 'Zapisuję…';
    msg.textContent = '';
    try {
      const response = await fetch('/api/contact',{
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({...window.cdAttribution, ...body}),
        signal: window.AbortSignal?.timeout?.(15000)
      });
      if (!response.ok || !(await response.json()).ok) throw new Error();
      msg.className = 'form-msg success';
      msg.textContent = en ? 'Thank you. We saved your application and will call you back.' :
        'Dziękujemy! Zapisaliśmy zgłoszenie. Oddzwonimy do Ciebie.';
      form.reset();
    } catch {
      msg.className = 'form-msg error';
      msg.innerHTML = (en ? 'We could not confirm your application. Call ' :
        'Nie udało się potwierdzić zgłoszenia. Zadzwoń pod ') +
        '<a href="tel:+48739980388">739 980 388</a> · <a href="https://wa.me/48739980388">WhatsApp</a>';
      window.cdEvent?.('form_error',body.interest);
    } finally {
      button.disabled = false;
      button.innerHTML = original;
    }
  });
});
