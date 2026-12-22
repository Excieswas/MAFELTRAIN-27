// Başvuru formu: doğrulama, gönderim, yükleniyor/başarı/hata durumları
(function () {
  var form = document.getElementById('apply-form');
  var submitBtn = document.getElementById('submit-btn');
  var alertBox = document.getElementById('alert');
  var noCommittees = document.getElementById('no-committees');
  var select = document.getElementById('committee_id');
  var mot = document.getElementById('motivation');

  // Kurallar: veritabanındaki kuralların aynısı (sunucu tarafı bunu ayrıca korur)
  var RULES = {
    committee_id: function (v) { return v ? '' : 'Please choose a committee.'; },
    full_name: function (v) { return v.length < 2 ? 'Enter your full name.' : v.length > 120 ? 'Keep this under 120 characters.' : ''; },
    email: function (v) {
      var ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
      return ok ? '' : 'Enter a valid email address.';
    },
    phone: function (v) {
      return /^\+?[0-9 ()\-]{7,30}$/.test(v) ? '' : 'Enter a valid phone number, digits only with an optional leading +.';
    },
    school: function (v) { return v.length < 2 ? 'Enter your school or institution.' : v.length > 160 ? 'Keep this under 160 characters.' : ''; },
    grade: function (v) { return v.length < 1 ? 'Enter your grade or class.' : v.length > 40 ? 'Keep this under 40 characters.' : ''; },
    english_level: function (v) {
      return ['Basic', 'Intermediate', 'Advanced', 'Fluent', 'Native'].indexOf(v) === -1 ? 'Choose your English level.' : '';
    },
    previous_mun_experience: function (v) { return v.length > 1000 ? 'Keep this under 1000 characters.' : ''; },
    motivation: function (v) {
      if (v.length < 50) return 'Your motivation letter needs at least 50 characters.';
      if (v.length > 2000) return 'Your motivation letter can be at most 2000 characters.';
      return '';
    },
  };

  function val(name) {
    var el = form.elements[name];
    return el ? el.value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim() : '';
  }

  function showFieldError(name, msg) {
    var el = form.elements[name];
    var err = document.getElementById('err-' + name);
    if (el) el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (err) err.textContent = msg || '';
  }

  function validateField(name) {
    var msg = RULES[name](val(name));
    showFieldError(name, msg);
    return msg;
  }

  function validateAll() {
    var first = null;
    Object.keys(RULES).forEach(function (name) {
      var msg = validateField(name);
      if (msg && !first) first = name;
    });
    return first;
  }

  function setAlert(msg) {
    if (!msg) { alertBox.classList.add('hidden'); alertBox.textContent = ''; return; }
    alertBox.textContent = msg;
    alertBox.classList.remove('hidden');
    alertBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function setBusy(busy) {
    submitBtn.disabled = busy;
    submitBtn.innerHTML = busy
      ? '<span class="spinner" aria-hidden="true"></span> Sending…'
      : 'Submit application';
    form.setAttribute('aria-busy', busy ? 'true' : 'false');
  }

  // Komiteleri yükle: sadece açık olanlar seçilebilir
  async function loadCommittees() {
    var res = await sb.from('committees').select('id, name, abbreviation, applications_open').order('position');
    if (res.error) throw res.error;
    var list = res.data || [];
    if (!list.length) {
      noCommittees.classList.remove('hidden');
      return;
    }
    var preselect = new URLSearchParams(location.search).get('committee');
    select.innerHTML = '<option value="">Select a committee</option>' + list.map(function (c) {
      var label = window.MFT.esc(c.name) + ' (' + window.MFT.esc(c.abbreviation) + ')' + (c.applications_open ? '' : ' — closed');
      return '<option value="' + window.MFT.esc(c.id) + '"' + (c.applications_open ? '' : ' disabled') + '>' + label + '</option>';
    }).join('');
    if (preselect && list.some(function (c) { return c.id === preselect && c.applications_open; })) {
      select.value = preselect;
    }
    form.classList.remove('hidden');
  }

  // Motivasyon mektubu sayacı
  mot.addEventListener('input', function () {
    document.getElementById('mot-count').textContent = mot.value.length;
  });

  // Alanı terk edince doğrula (kullanıcı hatayı hemen görsün)
  Object.keys(RULES).forEach(function (name) {
    var el = form.elements[name];
    if (!el) return;
    el.addEventListener('blur', function () { validateField(name); });
    el.addEventListener('input', function () {
      // Hata gösterildiyse yazarken düzeltilsin
      if (el.getAttribute('aria-invalid') === 'true') validateField(name);
    });
  });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    setAlert('');

    // Bot kontrolü: gizli alan doluysa sessizce "başarılı" say
    if (val('website')) {
      location.href = 'success.html';
      return;
    }

    var firstBad = validateAll();
    if (firstBad) {
      setAlert('Please correct the highlighted fields.');
      form.elements[firstBad].focus();
      return;
    }

    var email = val('email').toLowerCase();
    var committeeId = val('committee_id');
    var committeeName = select.options[select.selectedIndex].text;
    var abbr = (committeeName.match(/\(([^)]+)\)/) || [])[1] || '';

    setBusy(true);
    var res = await sb.from('applications').insert({
      committee_id: committeeId,
      full_name: val('full_name'),
      email: email,
      phone: val('phone'),
      school: val('school'),
      grade: val('grade'),
      previous_mun_experience: val('previous_mun_experience'),
      motivation: val('motivation'),
      english_level: val('english_level'),
      status: 'pending',
      conference_key: 'default',
    });
    setBusy(false);

    if (res.error) {
      // 23505: aynı e-posta zaten başvurmuş
      if (res.error.code === '23505') {
        showFieldError('email', 'This email has already applied.');
        form.elements.email.focus();
        setAlert('An application with this email already exists for this conference.');
      } else if (res.error.code === '42501') {
        // RLS reddetti: komite kapanmış olabilir
        setAlert('This committee is no longer accepting applications. Please choose another.');
        await loadCommittees();
      } else {
        console.error(res.error);
        setAlert('Your application could not be saved. Please try again.');
      }
      return;
    }

    var first = val('full_name').split(' ')[0] || '';
    location.href = 'success.html?n=' + encodeURIComponent(first) + '&c=' + encodeURIComponent(abbr);
  });

  document.getElementById('year').textContent = new Date().getFullYear();

  document.addEventListener('DOMContentLoaded', function () {
    if (!window.sb) return;
    loadCommittees().catch(function (err) {
      console.error(err);
      setAlert('Committees could not be loaded. Please refresh the page.');
    });
  });
})();
