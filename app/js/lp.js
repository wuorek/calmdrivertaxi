/* Formularze na stronie głównej i ofertach. */
document.querySelectorAll('form.lp-form, #contact-form').forEach(function (form) {
  const button = form.querySelector('[type=submit]');
  const msg = form.querySelector('.form-msg');
  const phone = form.elements.phone;
  const email = form.elements.email;
  const box = form.querySelector('.verification');
  let widget;
  let token = '';
  let siteKey = '';
  const english = () => document.documentElement.lang === 'en';
  const phoneHint = () => english() ? 'Enter a Polish phone number, e.g. +48 739 980 388.' :
    'Podaj poprawny polski numer telefonu, np. 739 980 388 lub +48 739 980 388.';
  function showVerificationError() {
    token = '';
    msg.className = 'form-msg error';
    msg.innerHTML = (english() ? 'Verification failed. Try again or call ' :
      'Nie udało się potwierdzić zgłoszenia. Spróbuj ponownie lub zadzwoń pod ') +
      '<a href="tel:+48739980388">739 980 388</a> · <a href="https://wa.me/48739980388">WhatsApp</a>';
  }
  async function prepareVerification() {
    const response = await fetch('/api/form-config',{cache:'no-store',signal:window.AbortSignal?.timeout?.(6000)});
    if (!response.ok) throw Error();
    siteKey = (await response.json()).siteKey;
    if (!siteKey) return;
    if (!window.turnstile) {
      await new Promise((resolve,reject) => {
        const script = document.createElement('script');
        const timer = setTimeout(reject,10000);
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.onload = () => { clearTimeout(timer); resolve(); };
        script.onerror = () => { clearTimeout(timer); reject(); };
        document.head.appendChild(script);
      });
    }
    box.hidden = false;
    widget = window.turnstile.render(box,{
      sitekey:siteKey, action:'recruitment', size:box.clientWidth < 300 ? 'compact' : 'flexible',
      language:english() ? 'en' : 'pl',
      callback(value) { token = value; },
      'expired-callback'() { token = ''; },
      'error-callback'() { showVerificationError(); return true; }
    });
  }
  let ready;
  function load() {
    ready = prepareVerification().then(() => true).catch(() => {
      ready = null;
      showVerificationError();
      return false;
    });
    return ready;
  }
  load();
  phone.maxLength = 40;
  form.elements.name.maxLength = 80;
  if (email) email.maxLength = 254;
  if (form.elements.message) form.elements.message.maxLength = 1000;
  form.addEventListener('submit',async function (e) {
    e.preventDefault();
    if (button.disabled) return;
    const en = english();
    const body = Object.fromEntries(new FormData(form));
    const national = /^(?:(?:\+|00)?48)?([2-9]\d{8})$/.exec(phone.value.replace(/[\s().-]/g,''));
    const validPhone = national && !/^(\d)\1{8}$/.test(national[1]);
    const invalid = !body.name.trim() ? form.elements.name : !validPhone ? phone :
      email && !email.validity.valid ? email : null;
    msg.className = 'form-msg error';
    if (invalid) {
      if (invalid.closest('details')) invalid.closest('details').open = true;
      invalid.focus();
      msg.textContent = invalid === phone ? phoneHint() : en ? 'Check your name, phone number and optional email.' : 'Sprawdź imię, numer telefonu i opcjonalny adres e-mail.';
      return;
    }
    msg.className = 'form-msg';
    const original = button.innerHTML;
    button.disabled = true;
    button.textContent = en ? 'Saving…' : 'Zapisuję…';
    msg.textContent = '';
    try {
      if (!await (ready || load())) return;
      if (siteKey && !token) {
        msg.className = 'form-msg error';
        msg.textContent = en ? 'Complete verification above and submit again.' : 'Dokończ weryfikację powyżej i wyślij ponownie.';
        box.scrollIntoView({block:'center'});
        return;
      }
      if (siteKey) body['cf-turnstile-response'] = token;
      const response = await fetch('/api/contact',{
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({...window.cdAttribution, ...body}),
        signal: window.AbortSignal?.timeout?.(15000)
      });
      const result = await response.json();
      if (result.error === 'phone') {
        msg.className = 'form-msg error';
        msg.textContent = phoneHint();
        phone.focus();
        return;
      }
      if (result.error === 'verification' || result.error === 'verification_unavailable') {
        showVerificationError();
        if (!siteKey) load();
        return;
      }
      if (!response.ok || !result.ok) throw new Error();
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
      if (widget !== undefined && body['cf-turnstile-response']) {
        token = '';
        window.turnstile.reset(widget);
      }
    }
  });
});
