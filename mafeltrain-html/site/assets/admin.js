// Yönetim paneli. Güvenlik veritabanı kurallarında (RLS + is_admin) sağlanır.
// Buradaki kontroller sadece arayüz içindir; asıl koruma sunucu tarafındadır.
(function () {
  var M = window.MFT;
  var E = function (s) { return M.esc(s); };
  var $ = function (id) { return document.getElementById(id); };
  var view = $('view');
  var committees = [];
  var currentTab = 'overview';

  var STATUS_LABEL = { pending: 'Bekliyor', accepted: 'Kabul', rejected: 'Red' };

  /* ---------- Giriş ---------- */

  async function isAdmin(uid) {
    var res = await sb.from('admin_users').select('id').eq('id', uid).maybeSingle();
    return !res.error && !!res.data;
  }

  function showLogin() {
    $('app-view').classList.add('hidden');
    $('login-view').classList.remove('hidden');
  }

  function showApp() {
    $('login-view').classList.add('hidden');
    $('app-view').classList.remove('hidden');
    go('overview');
  }

  function loginError(msg) {
    var a = $('login-alert');
    a.textContent = msg;
    a.classList.remove('hidden');
  }

  $('login-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    $('login-alert').classList.add('hidden');
    var email = $('login-email').value.trim();
    var password = $('login-password').value;
    if (!email || !password) return loginError('E-posta ve şifre girin.');

    var btn = $('login-btn');
    btn.disabled = true;
    btn.textContent = 'Giriş yapılıyor…';
    var res = await sb.auth.signInWithPassword({ email: email, password: password });
    btn.disabled = false;
    btn.textContent = 'Giriş yap';

    if (res.error) return loginError('E-posta veya şifre hatalı.');
    if (!(await isAdmin(res.data.user.id))) {
      await sb.auth.signOut();
      return loginError('Bu hesap yönetici olarak tanımlı değil.');
    }
    $('login-password').value = '';
    showApp();
  });

  $('logout-btn').addEventListener('click', async function () {
    await sb.auth.signOut();
    showLogin();
  });

  document.querySelectorAll('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () { go(b.getAttribute('data-tab')); });
  });

  function markTab(tab) {
    document.querySelectorAll('[data-tab]').forEach(function (b) {
      if (b.getAttribute('data-tab') === tab) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
  }

  function go(tab) {
    currentTab = tab;
    markTab(tab);
    var map = { overview: renderOverview, applications: renderApplications, committees: renderCommittees, content: renderContent };
    (map[tab] || renderOverview)();
  }

  async function loadCommittees() {
    var res = await sb.from('committees').select('*').order('position');
    if (res.error) throw res.error;
    committees = res.data || [];
    return committees;
  }

  function nameOf(id) {
    var c = committees.find(function (x) { return x.id === id; });
    return c ? c.abbreviation : '—';
  }

  function fail(err) {
    console.error(err);
    M.toast('Bir hata oluştu: ' + (err && err.message ? err.message : 'bilinmeyen hata'), 'error');
  }

  /* ---------- Genel bakış ---------- */

  async function renderOverview() {
    view.innerHTML = '<h1>Genel bakış</h1><p class="muted">Yükleniyor…</p>';
    try {
      await loadCommittees();
      var res = await sb.from('applications').select('id,status,committee_id,full_name,email,created_at').order('created_at', { ascending: false });
      if (res.error) throw res.error;
      var list = res.data || [];
      var count = function (s) { return list.filter(function (a) { return a.status === s; }).length; };
      var perC = committees.map(function (c) {
        return { name: c.abbreviation, count: list.filter(function (a) { return a.committee_id === c.id; }).length };
      });
      var max = Math.max.apply(null, [1].concat(perC.map(function (p) { return p.count; })));

      view.innerHTML =
        '<h1>Genel bakış</h1><p class="muted">Evin durumu, bir bakışta.</p>' +
        '<div class="stats">' +
          stat(list.length, 'Toplam başvuru') + stat(count('pending'), 'Bekleyen') +
          stat(count('accepted'), 'Kabul edilen') + stat(count('rejected'), 'Reddedilen') +
        '</div>' +
        '<div class="card-panel"><h2>Komiteye göre başvurular</h2>' +
          (perC.length ? '<ul class="bars">' + perC.map(function (p) {
            return '<li><div class="top"><span>' + E(p.name) + '</span><span class="muted">' + p.count + '</span></div>' +
              '<div class="track" role="img" aria-label="' + E(p.name) + ': ' + p.count + ' başvuru">' +
              '<div class="fill" style="width:' + Math.round((p.count / max) * 100) + '%"></div></div></li>';
          }).join('') + '</ul>' : '<p class="muted">Henüz komite yok.</p>') +
        '</div>' +
        '<div class="card-panel"><h2>Son başvurular</h2>' +
          (list.length ? '<div class="list-rows">' + list.slice(0, 8).map(function (a) {
            return '<div><div><span>' + E(a.full_name) + '</span><br><span class="muted" style="font-size:.85rem">' + E(a.email) + '</span></div>' +
              '<div class="row gap">' + '<span class="muted">' + E(nameOf(a.committee_id)) + '</span>' +
              '<span class="pill ' + a.status + '">' + STATUS_LABEL[a.status] + '</span></div></div>';
          }).join('') + '</div>' : '<p class="muted">Henüz başvuru yok.</p>') +
        '</div>';
    } catch (err) { fail(err); }
  }

  function stat(n, label) {
    return '<div class="stat"><div class="n">' + n + '</div><div class="l">' + E(label) + '</div></div>';
  }

  /* ---------- Başvurular ---------- */

  async function renderApplications() {
    view.innerHTML = '<h1>Başvurular</h1>' +
      '<div class="filters">' +
        '<input class="input" id="f-q" placeholder="Ad veya e-posta ara" aria-label="Ad veya e-posta ara">' +
        '<select class="input" id="f-c" aria-label="Komite"><option value="">Tüm komiteler</option></select>' +
        '<select class="input" id="f-s" aria-label="Durum"><option value="">Tüm durumlar</option>' +
          '<option value="pending">Bekliyor</option><option value="accepted">Kabul</option><option value="rejected">Red</option></select>' +
      '</div>' +
      '<div class="table-wrap" id="app-table"><p class="muted">Yükleniyor…</p></div>';
    try {
      await loadCommittees();
      $('f-c').insertAdjacentHTML('beforeend', committees.map(function (c) {
        return '<option value="' + E(c.id) + '">' + E(c.abbreviation) + '</option>';
      }).join(''));
      ['f-q', 'f-c', 'f-s'].forEach(function (id) {
        $(id).addEventListener('input', loadApps);
        $(id).addEventListener('change', loadApps);
      });
      loadApps();
    } catch (err) { fail(err); }
  }

  async function loadApps() {
    var q = sb.from('applications').select('id,full_name,email,status,committee_id,created_at').order('created_at', { ascending: false }).limit(500);
    if ($('f-c').value) q = q.eq('committee_id', $('f-c').value);
    if ($('f-s').value) q = q.eq('status', $('f-s').value);
    var res = await q;
    if (res.error) return fail(res.error);

    var term = $('f-q').value.trim().toLowerCase();
    var rows = (res.data || []).filter(function (a) {
      return !term || a.full_name.toLowerCase().indexOf(term) !== -1 || a.email.toLowerCase().indexOf(term) !== -1;
    });

    if (!rows.length) {
      $('app-table').innerHTML = '<div class="empty">Bu filtrelere uyan başvuru yok.</div>';
      return;
    }
    $('app-table').innerHTML = '<table><thead><tr>' +
      '<th>AD</th><th>E-POSTA</th><th>KOMİTE</th><th>DURUM</th><th>TARİH</th></tr></thead><tbody>' +
      rows.map(function (a) {
        return '<tr class="click" data-id="' + E(a.id) + '">' +
          '<td>' + E(a.full_name) + '</td><td class="muted">' + E(a.email) + '</td>' +
          '<td>' + E(nameOf(a.committee_id)) + '</td>' +
          '<td><span class="pill ' + a.status + '">' + STATUS_LABEL[a.status] + '</span></td>' +
          '<td class="muted">' + M.fmtDate(a.created_at) + '</td></tr>';
      }).join('') + '</tbody></table>';

    $('app-table').querySelectorAll('tr[data-id]').forEach(function (tr) {
      tr.addEventListener('click', function () { openApplication(tr.getAttribute('data-id')); });
    });
  }

  async function openApplication(id) {
    var res = await sb.from('applications').select('*').eq('id', id).single();
    if (res.error) return fail(res.error);
    var a = res.data;

    var box = M.openModal(
      '<h2>' + E(a.full_name) + '</h2>' +
      '<p class="muted">' + E(nameOf(a.committee_id)) + ' · ' + M.fmtDate(a.created_at) + '</p>' +
      '<dl class="kv">' +
        kv('E-posta', '<a href="mailto:' + E(a.email) + '">' + E(a.email) + '</a>') +
        kv('Telefon', E(a.phone)) +
        kv('Okul', E(a.school)) +
        kv('Sınıf', E(a.grade)) +
        kv('İngilizce seviyesi', E(a.english_level)) +
        kv('Önceki MUN deneyimi', E(a.previous_mun_experience || '—')) +
        kv('Motivasyon mektubu', E(a.motivation)) +
      '</dl>' +
      '<p class="muted" style="font-size:.7rem;letter-spacing:.14em">KARAR</p>' +
      '<div class="row gap" style="margin:.8rem 0 1.6rem">' +
        ['pending', 'accepted', 'rejected'].map(function (s) {
          return '<button type="button" class="btn small ' + (a.status === s ? 'solid' : '') + '" data-status="' + s + '"' +
            (a.status === s ? ' disabled' : '') + '>' + STATUS_LABEL[s] + '</button>';
        }).join('') +
      '</div>' +
      '<label class="label" for="notes">Özel notlar (sadece yönetim görür)</label>' +
      '<textarea class="input" id="notes" rows="4" maxlength="4000">' + E(a.admin_notes || '') + '</textarea>' +
      '<div class="row between" style="margin-top:1.2rem">' +
        '<button type="button" class="btn small danger" id="del-app">Başvuruyu sil</button>' +
        '<div class="row gap"><button type="button" class="btn small ghost" data-close>Kapat</button>' +
        '<button type="button" class="btn small" id="save-notes">Notu kaydet</button></div>' +
      '</div>'
    );

    box.querySelectorAll('[data-status]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var s = btn.getAttribute('data-status');
        var r = await sb.from('applications').update({ status: s }).eq('id', id);
        if (r.error) return fail(r.error);
        M.toast('Durum: ' + STATUS_LABEL[s], 'ok');
        M.closeModal();
        go(currentTab);
      });
    });
    box.querySelector('[data-close]').addEventListener('click', M.closeModal);
    box.querySelector('#save-notes').addEventListener('click', async function () {
      var r = await sb.from('applications').update({ admin_notes: box.querySelector('#notes').value }).eq('id', id);
      if (r.error) return fail(r.error);
      M.toast('Notlar kaydedildi.', 'ok');
    });
    box.querySelector('#del-app').addEventListener('click', async function () {
      var ok = await M.confirmDialog({
        title: 'Başvuru silinsin mi?',
        message: 'Bu işlem geri alınamaz. Başvuru sahibinin bilgileri tamamen silinecek.',
        confirmText: 'Kalıcı olarak sil',
        danger: true,
      });
      if (!ok) return;
      var r = await sb.from('applications').delete().eq('id', id);
      if (r.error) return fail(r.error);
      M.toast('Başvuru silindi.', 'ok');
      M.closeModal();
      go(currentTab);
    });
  }

  function kv(label, valueHtml) {
    return '<div><dt>' + E(label) + '</dt><dd>' + valueHtml + '</dd></div>';
  }

  /* ---------- Komiteler ---------- */

  async function renderCommittees() {
    view.innerHTML = '<h1>Komiteler</h1>' +
      '<p class="muted" style="max-width:640px">Varsayılan olarak üç komite vardır. Yaptığınız değişiklikler anında sitede görünür.</p>' +
      '<div id="c-list" style="margin-top:2rem"><p class="muted">Yükleniyor…</p></div>' +
      '<div class="card-panel"><h2 id="c-form-title">Yeni komite ekle</h2>' +
        '<form id="c-form" novalidate class="admin-form">' +
          '<input type="hidden" id="c-id">' +
          '<div class="field"><label for="c-name">Komite adı</label><input id="c-name" maxlength="120" required></div>' +
          '<div class="field"><label for="c-abbr">Kısaltma</label><input id="c-abbr" maxlength="12" required></div>' +
          '<div class="field full"><label for="c-desc">Açıklama</label><textarea id="c-desc" rows="4" maxlength="1200"></textarea>' +
            '<div class="hint"><span id="c-desc-count">0</span> / 1200</div></div>' +
          '<div class="field"><label for="c-img">Görsel (JPG, PNG, WebP — en fazla 4 MB)</label>' +
            '<input id="c-img" type="file" accept="image/jpeg,image/png,image/webp" class="input"></div>' +
          '<label class="row gap" style="font-size:.9rem;color:var(--smoke)"><input type="checkbox" id="c-open" checked> Başvurulara açık</label>' +
          '<div class="full row gap end">' +
            '<button type="button" class="btn ghost small" id="c-reset">Temizle</button>' +
            '<button type="submit" class="btn solid small" id="c-save">Kaydet</button>' +
          '</div>' +
        '</form></div>';

    $('c-desc').addEventListener('input', function () { $('c-desc-count').textContent = $('c-desc').value.length; });
    $('c-reset').addEventListener('click', resetCommitteeForm);
    $('c-form').addEventListener('submit', saveCommittee);
    await loadCommitteeList();
  }

  function resetCommitteeForm() {
    $('c-id').value = '';
    $('c-name').value = '';
    $('c-abbr').value = '';
    $('c-desc').value = '';
    $('c-desc-count').textContent = '0';
    $('c-img').value = '';
    $('c-open').checked = true;
    $('c-form-title').textContent = 'Yeni komite ekle';
  }

  async function loadCommitteeList() {
    try {
      await loadCommittees();
      var apps = await sb.from('applications').select('committee_id');
      var counts = {};
      (apps.data || []).forEach(function (a) { counts[a.committee_id] = (counts[a.committee_id] || 0) + 1; });

      if (!committees.length) {
        $('c-list').innerHTML = '<div class="empty">Henüz komite yok. Aşağıdan ekleyin.</div>';
        return;
      }
      $('c-list').innerHTML = '<div class="list-rows">' + committees.map(function (c) {
        var n = counts[c.id] || 0;
        return '<div>' +
          '<div><div style="font-family:var(--serif);font-size:1.4rem">' + E(c.name) + ' <span class="gold">(' + E(c.abbreviation) + ')</span></div>' +
          '<div class="muted" style="font-size:.88rem">' + n + ' başvuru · ' +
            '<span style="color:' + (c.applications_open ? 'var(--gold-soft)' : 'var(--danger)') + '">' +
            (c.applications_open ? 'Açık' : 'Kapalı') + '</span></div></div>' +
          '<div class="row gap" style="justify-content:flex-end">' +
            '<button type="button" class="btn small ghost" data-toggle="' + E(c.id) + '" data-open="' + c.applications_open + '">' +
              (c.applications_open ? 'Başvuruları kapat' : 'Başvuruları aç') + '</button>' +
            '<button type="button" class="btn small ghost" data-edit="' + E(c.id) + '">Düzenle</button>' +
            '<button type="button" class="btn small danger" data-del="' + E(c.id) + '" data-n="' + n + '">Sil</button>' +
          '</div></div>';
      }).join('') + '</div>';

      $('c-list').querySelectorAll('[data-toggle]').forEach(function (b) {
        b.addEventListener('click', async function () {
          var open = b.getAttribute('data-open') !== 'true';
          var r = await sb.from('committees').update({ applications_open: open }).eq('id', b.getAttribute('data-toggle'));
          if (r.error) return fail(r.error);
          M.toast(open ? 'Başvurular açıldı.' : 'Başvurular kapatıldı.', 'ok');
          renderCommittees();
        });
      });
      $('c-list').querySelectorAll('[data-edit]').forEach(function (b) {
        b.addEventListener('click', function () {
          var c = committees.find(function (x) { return x.id === b.getAttribute('data-edit'); });
          if (!c) return;
          $('c-id').value = c.id;
          $('c-name').value = c.name;
          $('c-abbr').value = c.abbreviation;
          $('c-desc').value = c.description || '';
          $('c-desc-count').textContent = (c.description || '').length;
          $('c-open').checked = c.applications_open;
          $('c-form-title').textContent = 'Komiteyi düzenle: ' + c.abbreviation;
          window.scrollTo({ top: $('c-form').getBoundingClientRect().top + window.scrollY - 120, behavior: 'smooth' });
        });
      });
      $('c-list').querySelectorAll('[data-del]').forEach(function (b) {
        b.addEventListener('click', async function () {
          var n = Number(b.getAttribute('data-n'));
          if (n > 0) {
            return M.toast('Bu komitede ' + n + ' başvuru var. Silmek yerine başvuruları kapatın.', 'error');
          }
          var ok = await M.confirmDialog({
            title: 'Komite silinsin mi?',
            message: 'Komite siteden kaldırılacak. Bu işlem geri alınamaz.',
            confirmText: 'Komiteyi sil',
            danger: true,
          });
          if (!ok) return;
          var r = await sb.from('committees').delete().eq('id', b.getAttribute('data-del'));
          if (r.error) return fail(r.error);
          M.toast('Komite silindi.', 'ok');
          renderCommittees();
        });
      });
    } catch (err) { fail(err); }
  }

  async function saveCommittee(e) {
    e.preventDefault();
    var id = $('c-id').value;
    var name = $('c-name').value.trim();
    var abbr = $('c-abbr').value.trim();
    var desc = $('c-desc').value.trim();

    if (name.length < 3) return M.toast('Komite adı en az 3 karakter olmalı.', 'error');
    if (!/^[A-Za-z0-9\-]{2,12}$/.test(abbr)) return M.toast('Kısaltma 2-12 karakter, sadece harf, rakam ve tire olmalı.', 'error');
    if (desc.length > 1200) return M.toast('Açıklama en fazla 1200 karakter olabilir.', 'error');

    var btn = $('c-save');
    btn.disabled = true;
    try {
      var imageUrl;
      var file = $('c-img').files[0];
      if (file) {
        if (['image/jpeg', 'image/png', 'image/webp'].indexOf(file.type) === -1) throw new Error('Görsel JPG, PNG veya WebP olmalı.');
        if (file.size > 4 * 1024 * 1024) throw new Error('Görsel 4 MB veya daha küçük olmalı.');
        var ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
        var path = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())) + '.' + ext;
        var up = await sb.storage.from('committee-images').upload(path, file, { contentType: file.type, upsert: false });
        if (up.error) throw up.error;
        imageUrl = sb.storage.from('committee-images').getPublicUrl(path).data.publicUrl;
      }

      var payload = { name: name, abbreviation: abbr.toUpperCase(), description: desc, applications_open: $('c-open').checked };
      if (imageUrl) payload.image_url = imageUrl;

      var r;
      if (id) {
        r = await sb.from('committees').update(payload).eq('id', id);
      } else {
        var max = committees.reduce(function (m, c) { return Math.max(m, c.position || 0); }, -1);
        payload.position = max + 1;
        r = await sb.from('committees').insert(payload);
      }
      if (r.error) throw r.error;
      M.toast(id ? 'Komite güncellendi.' : 'Komite eklendi.', 'ok');
      resetCommitteeForm();
      renderCommittees();
    } catch (err) {
      fail(err);
    } finally {
      btn.disabled = false;
    }
  }

  /* ---------- Site içeriği ---------- */

  var SETTING_TEXT = [
    ['conference_name', 'Konferans adı'],
    ['countdown_finished_message', 'Geri sayım bitince gösterilecek mesaj'],
    ['hero_title', 'Ana başlık'],
    ['hero_subtitle', 'Alt başlık'],
    ['about_vision', 'Hakkında: vizyon', true],
    ['about_mission', 'Hakkında: misyon', true],
    ['about_special', 'Hakkında: neyi özel kılar', true],
    ['about_quote', 'Sinematik alıntı', true],
    ['about_quote_author', 'Alıntı kaynağı'],
    ['location', 'Konum'],
    ['contact_email', 'İletişim e-postası'],
    ['contact_phone', 'İletişim telefonu'],
    ['social_instagram', 'Instagram bağlantısı'],
    ['social_x', 'X bağlantısı'],
    ['social_linkedin', 'LinkedIn bağlantısı'],
    ['social_youtube', 'YouTube bağlantısı'],
  ];

  async function renderContent() {
    view.innerHTML = '<h1>Site içeriği</h1><p class="muted">Her değişiklik anında siteye yansır.</p><div id="content-body"><p class="muted">Yükleniyor…</p></div>';
    try {
      var s = await M.loadSettings();
      var ann = await sb.from('announcements').select('*').order('position').order('created_at', { ascending: false });
      var faq = await sb.from('faq_entries').select('*').order('position');
      if (ann.error) throw ann.error;
      if (faq.error) throw faq.error;

      $('content-body').innerHTML =
        '<div class="card-panel"><h2>Geri sayım ve metinler</h2>' +
        '<form id="s-form" novalidate class="admin-form">' +
          '<div class="field full" style="display:grid;grid-template-columns:1fr;gap:.4rem">' +
            '<label for="s-date">Konferans tarihi ve saati (İstanbul)</label>' +
            '<input id="s-date" type="datetime-local" class="input" value="' + M.toIstanbulInput(s.conference_date) + '">' +
          '</div>' +
          '<label class="row gap full" style="font-size:.9rem;color:var(--smoke)"><input type="checkbox" id="s-cd" ' + (s.countdown_enabled ? 'checked' : '') + '> Geri sayımı anasayfada göster</label>' +
          SETTING_TEXT.map(function (f) {
            var id = 's-' + f[0];
            var val = E(s[f[0]] || '');
            var input = f[2]
              ? '<textarea id="' + id + '" class="input" rows="4">' + val + '</textarea>'
              : '<input id="' + id + '" class="input" value="' + val + '">';
            return '<div class="field ' + (f[2] ? 'full' : '') + '" style="display:grid;grid-template-columns:1fr;gap:.4rem">' +
              '<label for="' + id + '">' + E(f[1]) + '</label>' + input + '</div>';
          }).join('') +
          '<div class="full row end"><button type="submit" class="btn solid small" id="s-save">Kaydet</button></div>' +
        '</form></div>' +

        '<div class="card-panel"><h2>Duyurular</h2>' +
          listEditor('ann', (ann.data || []).map(function (a) { return { id: a.id, t: a.title, b: a.body }; }), 'Başlık', 'Metin') +
        '</div>' +

        '<div class="card-panel"><h2>Sık sorulan sorular</h2>' +
          listEditor('faq', (faq.data || []).map(function (f) { return { id: f.id, t: f.question, b: f.answer }; }), 'Soru', 'Cevap') +
        '</div>';

      $('s-form').addEventListener('submit', saveSettings);
      bindListEditor('ann', 'announcements');
      bindListEditor('faq', 'faq_entries');
    } catch (err) { fail(err); }
  }

  function listEditor(prefix, items, tLabel, bLabel) {
    var rows = items.length
      ? '<div class="list-rows">' + items.map(function (it) {
          return '<div><div style="flex:1;min-width:0"><div style="font-family:var(--serif);font-size:1.2rem">' + E(it.t) + '</div>' +
            '<div class="muted" style="font-size:.88rem;white-space:pre-line">' + E(it.b) + '</div></div>' +
            '<button type="button" class="btn small danger" data-' + prefix + '-del="' + E(it.id) + '">Sil</button></div>';
        }).join('') + '</div>'
      : '<p class="muted">Henüz kayıt yok.</p>';
    return rows +
      '<form id="' + prefix + '-form" novalidate class="admin-form" style="margin-top:1.8rem">' +
        '<div class="field full"><label for="' + prefix + '-t">' + tLabel + '</label><input class="input" id="' + prefix + '-t" maxlength="300" required></div>' +
        '<div class="field full"><label for="' + prefix + '-b">' + bLabel + '</label><textarea class="input" id="' + prefix + '-b" rows="3" maxlength="2000"></textarea></div>' +
        '<div class="full row end"><button type="submit" class="btn small">Ekle</button></div>' +
      '</form>';
  }

  function bindListEditor(prefix, table) {
    $(prefix + '-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var t = $(prefix + '-t').value.trim();
      var b = $(prefix + '-b').value.trim();
      if (t.length < 2) return M.toast('Bu alan boş olamaz.', 'error');
      var row = table === 'announcements' ? { title: t, body: b, published: true } : { question: t, answer: b || '-' };
      var r = await sb.from(table).insert(row);
      if (r.error) return fail(r.error);
      M.toast('Eklendi.', 'ok');
      renderContent();
    });
    document.querySelectorAll('[data-' + prefix + '-del]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var ok = await M.confirmDialog({
          title: 'Silinsin mi?',
          message: 'Bu kayıt siteden kaldırılacak. Geri alınamaz.',
          confirmText: 'Sil',
          danger: true,
        });
        if (!ok) return;
        var r = await sb.from(table).delete().eq('id', btn.getAttribute('data-' + prefix + '-del'));
        if (r.error) return fail(r.error);
        M.toast('Silindi.', 'ok');
        renderContent();
      });
    });
  }

  async function saveSettings(e) {
    e.preventDefault();
    var btn = $('s-save');
    btn.disabled = true;
    var payload = { countdown_enabled: $('s-cd').checked };
    var dateVal = $('s-date').value;
    if (!dateVal || isNaN(Date.parse(dateVal + ':00+03:00'))) {
      btn.disabled = false;
      return M.toast('Geçerli bir tarih ve saat girin.', 'error');
    }
    payload.conference_date = M.fromIstanbulInput(dateVal);
    SETTING_TEXT.forEach(function (f) { payload[f[0]] = $('s-' + f[0]).value.trim(); });
    if (!payload.conference_name || payload.conference_name.length < 2) {
      btn.disabled = false;
      return M.toast('Konferans adı en az 2 karakter olmalı.', 'error');
    }
    if (payload.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.contact_email)) {
      btn.disabled = false;
      return M.toast('İletişim e-postası geçerli değil.', 'error');
    }
    var r = await sb.from('conference_settings').update(payload).eq('id', 1);
    btn.disabled = false;
    if (r.error) return fail(r.error);
    M.toast('Kaydedildi. Siteye yansıması birkaç saniye sürebilir.', 'ok');
  }

  /* ---------- Başlangıç ---------- */

  async function init() {
    if (!window.sb) return;
    var s = await sb.auth.getSession();
    var session = s.data && s.data.session;
    if (session && (await isAdmin(session.user.id))) return showApp();
    if (session) await sb.auth.signOut();
    showLogin();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
