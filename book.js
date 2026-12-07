// Живая тепловая карта стакана BTC/USDT (публичный API Binance, без ключей)
(() => {
  const cv = document.getElementById('book');
  const ctx = cv.getContext('2d');
  const dot = document.getElementById('liveDot');
  const title = document.getElementById('liveTitle');
  const priceEl = document.getElementById('livePrice');
  const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com'];
  const COL = 4;          // ширина одного среза, px
  const PROFILE = 70;     // ширина профиля справа, px
  const AXIS = 64;        // подписи цен справа
  let W, H, dpr, hostIdx = 0, fails = 0;
  let cols = [];          // история: {mid, bids:[[p,q]], asks:[[p,q]]}
  let center = null, span = null;

  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  window.addEventListener('resize', size);

  // палитра: глубокий синий → бирюзовый → жёлтый → белый
  const stops = [[6, 8, 11], [16, 44, 92], [22, 120, 140], [240, 190, 60], [255, 248, 225]];
  function color(t) {
    t = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    const i = Math.min(Math.floor(t), stops.length - 2), f = t - i;
    const a = stops[i], b = stops[i + 1];
    return `rgb(${a[0] + (b[0] - a[0]) * f | 0},${a[1] + (b[1] - a[1]) * f | 0},${a[2] + (b[2] - a[2]) * f | 0})`;
  }
  const fmt = p => p.toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

  async function tick() {
    try {
      const r = await fetch(`${HOSTS[hostIdx]}/api/v3/depth?symbol=BTCUSDT&limit=1000`, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      const bids = d.bids.map(x => [+x[0], +x[1]]), asks = d.asks.map(x => [+x[0], +x[1]]);
      const mid = (bids[0][0] + asks[0][0]) / 2;
      cols.push({ mid, bids, asks });
      const maxCols = Math.ceil(2000 / COL);
      if (cols.length > maxCols) cols.shift();
      // окно цен: ±0.12% от середины, плавно следует за ценой
      const want = mid * 0.0012;
      span = span ? span + (want - span) * 0.1 : want;
      center = center ? center + (mid - center) * 0.08 : mid;
      fails = 0;
      dot.classList.add('on');
      title.textContent = 'Стакан BTC/USDT · Binance · в реальном времени';
      priceEl.textContent = '$' + mid.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      draw();
    } catch (e) {
      fails++;
      if (fails % 2 === 0) hostIdx = (hostIdx + 1) % HOSTS.length;
      dot.classList.remove('on');
      if (!cols.length) title.textContent = 'Стакан BTC/USDT · нет связи с биржей, пробую снова…';
    }
    setTimeout(tick, document.hidden ? 5000 : (cols.length < 90 ? 350 : 1000));
  }

  function draw() {
    if (!W) return;
    ctx.fillStyle = '#06080b'; ctx.fillRect(0, 0, W, H);
    if (!cols.length || !center) {
      ctx.fillStyle = '#4b5563'; ctx.font = '13px JetBrains Mono, monospace';
      ctx.fillText('загружаю стакан…', 16, H / 2); return;
    }
    const plotW = W - PROFILE - AXIS;
    const lo = center - span, hi = center + span;
    const rows = Math.floor(H / 3), rowH = H / rows, step = (hi - lo) / rows;
    const y = p => H - (p - lo) / (hi - lo) * H;

    // нормировка: 97-й перцентиль объёма на ячейку в последнем срезе
    function bin(c) {
      const a = new Float32Array(rows);
      for (const side of [c.bids, c.asks]) for (const [p, q] of side) {
        const i = Math.floor((p - lo) / step);
        if (i >= 0 && i < rows) a[i] += q;
      }
      return a;
    }
    const last = bin(cols[cols.length - 1]);
    const sorted = Array.from(last).filter(v => v > 0).sort((a, b) => a - b);
    const ref = sorted.length ? sorted[Math.floor(sorted.length * 0.97)] || sorted[sorted.length - 1] : 1;
    const norm = v => Math.log1p(v) / Math.log1p(ref * 1.3);

    // тепловая карта
    const n = Math.min(cols.length, Math.floor(plotW / COL));
    for (let k = 0; k < n; k++) {
      const c = cols[cols.length - n + k], a = bin(c), x = plotW - (n - k) * COL;
      for (let i = 0; i < rows; i++) {
        if (a[i] <= 0) continue;
        ctx.fillStyle = color(norm(a[i]));
        ctx.fillRect(x, H - (i + 1) * rowH, COL, Math.ceil(rowH));
      }
    }
    // линия цены
    ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const c = cols[cols.length - n + k], x = plotW - (n - k) * COL + COL / 2;
      k ? ctx.lineTo(x, y(c.mid)) : ctx.moveTo(x, y(c.mid));
    }
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();

    // профиль текущего стакана справа
    const lastC = cols[cols.length - 1];
    const prof = (side, col) => {
      const a = new Float32Array(rows);
      for (const [p, q] of side) { const i = Math.floor((p - lo) / step); if (i >= 0 && i < rows) a[i] += q; }
      ctx.fillStyle = col;
      for (let i = 0; i < rows; i++) if (a[i] > 0) {
        const w = Math.min(1, norm(a[i])) * (PROFILE - 6);
        ctx.fillRect(plotW + 3, H - (i + 1) * rowH, w, Math.max(1, rowH - 0.5));
      }
    };
    prof(lastC.bids, '#2ea043'); prof(lastC.asks, '#da3633');

    // ось цен
    ctx.fillStyle = '#06080b'; ctx.fillRect(plotW + PROFILE, 0, AXIS, H);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.fillStyle = '#8b949e'; ctx.textBaseline = 'middle';
    const tickStep = niceStep((hi - lo) / 6);
    for (let p = Math.ceil(lo / tickStep) * tickStep; p < hi; p += tickStep) {
      const yy = y(p);
      if (yy < 8 || yy > H - 8) continue;
      ctx.fillText(fmt(p), plotW + PROFILE + 8, yy);
      ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(0, yy, plotW, 1); ctx.fillStyle = '#8b949e';
    }
    // метка текущей цены
    const ym = y(lastC.mid);
    ctx.fillStyle = '#fff'; ctx.fillRect(plotW + PROFILE, ym - 9, AXIS, 18);
    ctx.fillStyle = '#06080b'; ctx.fillText(fmt(lastC.mid), plotW + PROFILE + 8, ym);
  }
  function niceStep(x) {
    const p = Math.pow(10, Math.floor(Math.log10(x))), m = x / p;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
  }

  size();
  tick();
})();
