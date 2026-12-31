/* Przypisanie źródła bez plików cookie i identyfikatorów odwiedzających. */
(function () {
  const params = new URLSearchParams(location.search);
  const own = location.origin;
  const ref = document.referrer ? new URL(document.referrer) : null;
  const fromHere = ref && ref.origin === own;
  const field = name => {
    const value = params.get(name) || '';
    return /^[a-z0-9._-]{1,48}$/i.test(value) && !/\d{7}/.test(value) ? value.toLowerCase() : '';
  };
  const landing = params.get('cd_entry');
  const carried = fromHere && landing && /^\/[a-z0-9./-]{0,148}$/.test(landing);
  const host = ref && !fromHere ? ref.hostname.replace(/^www\./,'') : '';
  const source = field('utm_source') || (carried && field('cd_source')) ||
    (params.has('gclid') ? 'google_ads' : params.has('fbclid') ? 'facebook' : host || 'unknown');
  const data = window.cdAttribution = {
    source, medium:field('utm_medium') || (carried ? field('cd_medium') : ''),
    campaign:field('utm_campaign') || (carried ? field('cd_campaign') : ''),
    content:field('utm_content') || (carried ? field('cd_content') : ''),
    landing:carried ? landing : location.pathname, page:location.pathname
  };
  window.cdEvent = function (event,interest) {
    fetch('/api/event',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...data,event,interest})}).catch(function () {});
  };
  if (!fromHere) window.cdEvent('entry',params.get('auto') || 'info');
  function follow(e) {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || (e.type === 'auxclick' && e.button !== 1)) return;
    const url = new URL(a.href);
    const car = document.querySelector('[name=interest]')?.value || 'info';
    if (url.protocol === 'tel:') return window.cdEvent('phone',car);
    if (url.hostname === 'wa.me') return window.cdEvent('whatsapp',car);
    if (url.origin !== own || url.pathname === location.pathname || !url.pathname.match(/(\/|\.html)$/)) return;
    if (/^\/(praca-|wynajem-)/.test(url.pathname) || url.hash === '#calculator') {
      window.cdEvent('offer',url.searchParams.get('auto') || car);
    }
    // Parametry dopisujemy dopiero przy przejściu, bez modyfikacji linków indeksowanych przez roboty.
    url.searchParams.set('cd_entry',data.landing);
    for (const key of ['source','medium','campaign','content']) {
      if (data[key]) url.searchParams.set('cd_'+key,data[key]);
    }
    a.href = url.href;
  }
  document.addEventListener('click',follow);
  document.addEventListener('auxclick',follow);
})();
