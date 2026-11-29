// Wspólne dla telefonu i ekranu: rysowanie pasków wyników.
// Przy wielokrotnym wyborze procent liczony od liczby głosujących (suma może przekroczyć 100%).
window.rysujPaski = function (el, q, wyniki, glosy, moje) {
  const max = Math.max(0, ...wyniki);
  const lider = max > 0 ? wyniki.indexOf(max) : -1; // jedno podświetlenie na ekran, przy remisie pierwsza opcja
  if (el.dataset.q !== String(q.id) || el.children.length !== q.opcje.length) {
    el.dataset.q = q.id;
    el.innerHTML = '';
    q.opcje.forEach((t) => {
      const d = document.createElement('div');
      d.className = 'pasek';
      d.innerHTML = '<div class="wiersz"><span class="etykieta"></span><span class="proc"></span></div><div class="tor"><div class="wypel"></div></div>';
      d.querySelector('.etykieta').textContent = t;
      el.appendChild(d);
    });
  }
  [...el.children].forEach((d, i) => {
    const n = wyniki[i] || 0;
    const proc = glosy ? Math.round((n / glosy) * 100) : 0;
    d.querySelector('.proc').textContent = proc + '%';
    d.querySelector('.wypel').style.width = proc + '%';
    d.classList.toggle('lider', i === lider);
    d.classList.toggle('moja', !!(moje && moje.includes(i)));
  });
};
