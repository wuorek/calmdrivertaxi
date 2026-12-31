(function () {
  const el = id => document.getElementById(id);
  const own = el('btn-own');
  const rental = el('btn-rental');
  const fuel = el('fuel-cost');
  const price = el('rental-price');
  const hours = el('hours-slider');
  const fmt = n => new Intl.NumberFormat('pl-PL').format(Math.round(n)) + ' zł';
  function calculate() {
    const renting = rental.getAttribute('aria-pressed') === 'true';
    const cost = renting ? Number(price.value) : 40;
    const gross = Number(hours.value) * 40;
    const fuelCost = Math.min(9999, Math.max(0,Number(fuel.value) || 0));
    const weekly = gross - cost - fuelCost;
    el('hours-display').textContent = hours.value + ' h';
    el('gross').textContent = fmt(gross);
    el('rental-value').textContent = fmt(-cost);
    el('fuel-value').textContent = fmt(fuelCost ? -fuelCost : 0);
    el('hourly-rate').textContent = fmt(weekly / hours.value);
    el('weekly-earn').textContent = fmt(weekly);
    el('monthly-earn').textContent = fmt(weekly * 4.33);
  }
  function select(renting, explicit) {
    own.setAttribute('aria-pressed',String(!renting));
    rental.setAttribute('aria-pressed',String(renting));
    own.classList.toggle('active',!renting);
    rental.classList.toggle('active',renting);
    el('rental-choice').hidden = !renting;
    el('rental-cost-row').hidden = !renting;
    el('fee-row').hidden = renting;
    if (explicit) el('f-interest').value = renting ? 'rental' : 'own-car';
    calculate();
  }
  own.onclick = () => select(false,true);
  rental.onclick = () => select(true,true);
  for (const field of [hours,price,fuel]) field.addEventListener('input',calculate);
  fuel.addEventListener('change',() => {
    if (fuel.value) fuel.value = Math.max(0,Math.min(9999,Math.round(Number(fuel.value))));
    calculate();
  });
  const car = new URLSearchParams(location.search).get('auto');
  select(car === 'rental', ['rental','own-car'].includes(car));
})();
