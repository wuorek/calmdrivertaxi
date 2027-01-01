'use strict';
const {parsePhoneNumberFromString} = require('libphonenumber-js/max');

function polishPhone(value) {
  if (typeof value !== 'string' || value.length > 40) return null;
  const match = /^(?:(?:\+|00)?48)?(\d{9})$/.exec(value.replace(/[\s().-]/g,''));
  if (!match || /^(\d)\1{8}$/.test(match[1]) || match[1] === '123456789') return null;
  const phone = parsePhoneNumberFromString('+48' + match[1]);
  if (!phone?.isValid() || !['MOBILE','FIXED_LINE','FIXED_LINE_OR_MOBILE','VOIP'].includes(phone.getType())) return null;
  return phone.number;
}

// Marketing phrases, not the language of the applicant or a single link.
function adReason(name, message) {
  const text = (name + ' ' + message).normalize('NFKD').replace(/\p{M}|\p{Cf}/gu,'')
    .toLowerCase().replace(/ł/g,'l').replace(/\s+/g,' ');
  if (/add (?:your|the) (?:business|company|website) to|catalogue for travelers|list your business|dodaj swoja firme do|wpis do katalogu firm/.test(text)) return 'katalog';
  if (/guest post|link building|buy backlinks|seo services|uslugi seo|oferujemy pozycjonowanie|zainwestuj w kryptowaluty|kup obserwujacych|zwieksz sprzedaz/.test(text)) return 'reklama';
  const links = text.match(/https?:\/\/|www\./g) || [];
  const pitch = /no commission|free listing|reply ["']?yes|limited time offer|oferta handlowa|skorzystaj z oferty|zapraszamy do zakupu|promote your/.test(text);
  if (links.length >= 3 || (pitch && /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|pl|net|org|io|shop)\b/.test(text))) return 'promocja';
  return '';
}

const siteKey = process.env.TURNSTILE_SITE_KEY?.trim() || '';
const secret = process.env.TURNSTILE_SECRET_KEY?.trim() || '';
if (Boolean(siteKey) !== Boolean(secret) || (process.env.NODE_ENV === 'production' && !siteKey)) {
  throw Error('Turnstile requires both widget keys in production');
}
if (siteKey && (siteKey.length >= secret.length || (process.env.NODE_ENV === 'production' && [siteKey,secret].some(k => /^[123]x0{15}/.test(k))))) {
  throw Error('Invalid Turnstile configuration');
}
const hostname = new URL(process.env.CORS_ORIGIN || 'https://calmdriver.pl').hostname;

async function challenge(token) {
  if (!siteKey) return true;
  if (typeof token !== 'string' || !token.trim() || token.length > 2048) return false;
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method:'POST', body:new URLSearchParams({secret, response:token}),
    signal:AbortSignal.timeout(6000)
  });
  if (!response.ok) throw Error('Turnstile unavailable');
  const result = await response.json();
  return result.success === true && result.hostname === hostname && result.action === 'recruitment';
}
module.exports = {polishPhone, adReason, siteKey, challenge};
