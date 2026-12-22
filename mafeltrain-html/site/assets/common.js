// Ortak yardımcılar. Tüm sayfalar bunu kullanır.
(function () {
  var cfg = window.MFT_CONFIG || {};
  var configured =
    cfg.SUPABASE_URL && cfg.SUPABASE_URL.indexOf('BURAYA') === -1 &&
    cfg.SUPABASE_ANON_KEY && cfg.SUPABASE_ANON_KEY.indexOf('BURAYA') === -1;

  if (!configured) {
    document.addEventListener('DOMContentLoaded', function () {
      document.body.innerHTML =
        '<main style="padding:6rem 1.5rem;text-align:center;font-family:Georgia,serif;color:#e9dcc3">' +
        '<h1>Ayarlar eksik</h1>' +
        '<p style="color:#a69a8a">assets/config.js dosyasına Supabase URL ve anon key yazın.</p></main>';
    });
    return;
  }

  window.sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
  });

  // HTML kaçışı: veritabanından gelen her metin bunun içinden geçmeli.
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Küçük bildirim (toast)
  function toast(message, kind) {
    var el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.className = 'toast show ' + (kind || '');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.className = 'toast'; }, 3800);
  }

  // Özel onay penceresi (tarayıcının kendi confirm() kutusu yerine).
  // Kullanım: confirmDialog({title, message, confirmText}).then(function(ok){ ... })
  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var wrap = document.createElement('div');
      wrap.className = 'modal';
      wrap.innerHTML =
        '<div class="modal-box" role="alertdialog" aria-modal="true" aria-labelledby="cd-t">' +
        '<h2 id="cd-t">' + esc(opts.title) + '</h2>' +
        '<p class="muted">' + esc(opts.message) + '</p>' +
        '<div class="row end gap">' +
        '<button type="button" class="btn ghost" data-no>Vazgeç</button>' +
        '<button type="button" class="btn ' + (opts.danger ? 'danger' : '') + '" data-yes>' +
        esc(opts.confirmText || 'Onayla') + '</button></div></div>';
      document.body.appendChild(wrap);
      function done(v) {
        document.removeEventListener('keydown', onKey);
        wrap.remove();
        resolve(v);
      }
      function onKey(e) { if (e.key === 'Escape') done(false); }
      wrap.querySelector('[data-no]').onclick = function () { done(false); };
      wrap.querySelector('[data-yes]').onclick = function () { done(true); };
      wrap.onclick = function (e) { if (e.target === wrap) done(false); };
      document.addEventListener('keydown', onKey);
      wrap.querySelector('[data-no]').focus();
    });
  }

  // Açılır pencere (admin detay vb.). Döndürdüğü element içine HTML yazılabilir.
  function openModal(html) {
    closeModal();
    var wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.id = 'active-modal';
    wrap.innerHTML = '<div class="modal-box wide">' + html + '</div>';
    document.body.appendChild(wrap);
    wrap.onclick = function (e) { if (e.target === wrap) closeModal(); };
    document.addEventListener('keydown', escClose);
    return wrap.querySelector('.modal-box');
  }
  function escClose(e) { if (e.key === 'Escape') closeModal(); }
  function closeModal() {
    var m = document.getElementById('active-modal');
    if (m) m.remove();
    document.removeEventListener('keydown', escClose);
  }

  // Mobil menü
  function setupMenu() {
    var btn = document.getElementById('menu-btn');
    var menu = document.getElementById('mobile-menu');
    if (!btn || !menu) return;
    btn.addEventListener('click', function () {
      var open = menu.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.body.style.overflow = open ? 'hidden' : '';
    });
    menu.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () {
        menu.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
        document.body.style.overflow = '';
      });
    });
  }

  // Sayfa kaydırınca fade-in
  function setupReveal() {
    var els = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window)) {
      els.forEach(function (el) { el.classList.add('in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.12 });
    els.forEach(function (el) { io.observe(el); });
  }

  // Tarih: İstanbul saatiyle gösterim
  function fmtDate(iso) {
    return new Date(iso).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'medium', timeStyle: 'short' });
  }

  // datetime-local girişi için: "YYYY-MM-DDTHH:mm" (İstanbul saati)
  function toIstanbulInput(iso) {
    return new Date(iso).toLocaleString('sv-SE', { timeZone: 'Europe/Istanbul' }).slice(0, 16).replace(' ', 'T');
  }
  // İstanbul saatindeki girişi ISO'ya çevirir (UTC+03:00 sabit)
  function fromIstanbulInput(v) {
    return new Date(v + ':00+03:00').toISOString();
  }

  // Ayarları çek (anasayfa ve başlık için)
  async function loadSettings() {
    var res = await sb.from('conference_settings').select('*').eq('id', 1).single();
    if (res.error) throw res.error;
    return res.data;
  }

  // Mobil menü, reveal ve brand adı: her sayfada otomatik
  document.addEventListener('DOMContentLoaded', function () {
    setupMenu();
    setupReveal();
    loadSettings().then(function (s) {
      document.querySelectorAll('[data-brand]').forEach(function (el) {
        el.textContent = s.conference_name.toUpperCase();
      });
      document.title = s.conference_name + ' — Model United Nations';
    }).catch(function () { /* marka adı yoksa varsayılan kalır */ });
  });

  window.MFT = {
    esc: esc,
    toast: toast,
    confirmDialog: confirmDialog,
    openModal: openModal,
    closeModal: closeModal,
    setupReveal: setupReveal,
    fmtDate: fmtDate,
    toIstanbulInput: toIstanbulInput,
    fromIstanbulInput: fromIstanbulInput,
    loadSettings: loadSettings,
  };
})();
