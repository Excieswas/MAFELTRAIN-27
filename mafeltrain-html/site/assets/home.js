// Anasayfa: tüm içeriği veritabanından çeker ve yerleştirir.
(function () {
  var E = function (s) { return window.MFT.esc(s); };

  function $(id) { return document.getElementById(id); }

  function setText(id, value) {
    var el = $(id);
    if (el) el.textContent = value || '';
  }

  // Geri sayım: her saniye güncellenir
  var countdownTimer = null;
  function startCountdown(iso, finishedMessage) {
    var target = new Date(iso).getTime();
    var box = $('countdown');
    var finished = $('countdown-finished');

    function tick() {
      var diff = Math.max(0, target - Date.now());
      if (diff === 0) {
        clearInterval(countdownTimer);
        box.classList.add('hidden');
        finished.textContent = finishedMessage;
        finished.classList.remove('hidden');
        return;
      }
      var units = [
        ['Days', Math.floor(diff / 86400000)],
        ['Hours', Math.floor((diff / 3600000) % 24)],
        ['Minutes', Math.floor((diff / 60000) % 60)],
        ['Seconds', Math.floor((diff / 1000) % 60)],
      ];
      box.innerHTML = units.map(function (u) {
        return '<div class="unit"><div class="num">' + String(u[1]).padStart(2, '0') +
          '</div><div class="lbl">' + u[0] + '</div></div>';
      }).join('');
    }
    tick();
    clearInterval(countdownTimer);
    countdownTimer = setInterval(tick, 1000);
  }

  function renderCommittees(list) {
    var box = $('committee-list');
    if (!list.length) {
      box.innerHTML = '<div class="empty">The committees are not yet announced. Check back soon.</div>';
      return;
    }
    box.innerHTML = list.map(function (c) {
      var open = c.applications_open;
      var thumb = c.image_url
        ? '<img src="' + E(c.image_url) + '" alt="">'
        : '<span class="abbr-big" aria-hidden="true">' + E(c.abbreviation) + '</span>';
      var button = open
        ? '<a class="btn small" href="apply.html?committee=' + encodeURIComponent(c.id) + '">Apply</a>'
        : '<span class="btn small" aria-disabled="true" style="opacity:.5;cursor:not-allowed">Closed</span>';
      return '<article class="committee reveal">' +
        '<div class="thumb">' + thumb + '</div>' +
        '<div class="body">' +
          '<div class="head"><h3>' + E(c.name) + '</h3><span class="ab">' + E(c.abbreviation) + '</span></div>' +
          '<p>' + E(c.description) + '</p>' +
          '<div class="foot">' +
            '<span class="status ' + (open ? '' : 'closed') + '">' + (open ? 'APPLICATIONS OPEN' : 'APPLICATIONS CLOSED') + '</span>' +
            button +
          '</div>' +
        '</div></article>';
    }).join('');
    window.MFT.setupReveal();
  }

  function renderSchedule(list) {
    var box = $('schedule-list');
    if (!list.length) {
      box.outerHTML = '<div class="empty">The schedule will be published once the conference is confirmed.</div>';
      return;
    }
    box.innerHTML = list.map(function (s) {
      return '<li><div class="when">' + E(s.day_label) + ' · ' + E(s.time_label) + '</div>' +
        '<div class="what">' + E(s.title) + '</div></li>';
    }).join('');
  }

  function renderSecretariat(list) {
    var box = $('secretariat-list');
    if (!list.length) {
      $('secretariat-section').classList.add('hidden');
      return;
    }
    box.innerHTML = list.map(function (m) {
      return '<div><h3>' + E(m.full_name) + '</h3><p>' + E(m.role) + '</p></div>';
    }).join('');
  }

  function renderFaq(list) {
    var box = $('faq-list');
    if (!list.length) {
      box.innerHTML = '<div class="empty">No questions have been answered yet.</div>';
      return;
    }
    box.innerHTML = list.map(function (f) {
      return '<details><summary>' + E(f.question) + '</summary><p>' + E(f.answer) + '</p></details>';
    }).join('');
  }

  function renderAnnouncements(list) {
    var box = $('announcements');
    if (!list.length) {
      $('announcements-section').classList.add('hidden');
      return;
    }
    box.innerHTML = list.map(function (a) {
      return '<article><h3>' + E(a.title) + '</h3>' + (a.body ? '<p>' + E(a.body) + '</p>' : '') + '</article>';
    }).join('');
  }

  function renderSocials(s) {
    var links = [
      ['INSTAGRAM', s.social_instagram],
      ['X', s.social_x],
      ['LINKEDIN', s.social_linkedin],
      ['YOUTUBE', s.social_youtube],
    ].filter(function (l) { return l[1] && /^https?:\/\//.test(l[1]); });
    $('socials').innerHTML = links.map(function (l) {
      return '<a href="' + E(l[1]) + '" target="_blank" rel="noopener noreferrer">' + l[0] + '</a>';
    }).join('');
  }

  async function init() {
    if (!window.sb) return; // config eksikse common.js uyarı gösterir
    setText('year', new Date().getFullYear());
    try {
      var results = await Promise.all([
        window.MFT.loadSettings(),
        sb.from('committees').select('*').order('position', { ascending: true }),
        sb.from('announcements').select('*').eq('published', true).order('position').order('created_at', { ascending: false }),
        sb.from('faq_entries').select('*').order('position'),
        sb.from('schedule_items').select('*').order('position'),
        sb.from('secretariat_members').select('*').order('position'),
      ]);

      var s = results[0];
      var committees = results[1].data || [];
      var announcements = results[2].data || [];
      var faq = results[3].data || [];
      var schedule = results[4].data || [];
      var secretariat = results[5].data || [];

      // Metinler
      setText('hero-title', s.hero_title);
      setText('hero-subtitle', s.hero_subtitle);
      setText('about-vision', s.about_vision);
      setText('about-mission', s.about_mission);
      setText('about-special', s.about_special);
      setText('about-quote', s.about_quote ? '“' + s.about_quote + '”' : '');
      setText('about-quote-author', s.about_quote_author ? '— ' + s.about_quote_author : '');
      if (!s.about_quote) $('quote-block').classList.add('hidden');
      setText('location', s.location);
      setText('contact-email', s.contact_email);
      setText('contact-phone', s.contact_phone);
      if (!s.contact_email) $('contact-email').classList.add('hidden');
      if (!s.contact_phone) $('contact-phone').classList.add('hidden');

      // Geri sayım
      if (s.countdown_enabled) {
        startCountdown(s.conference_date, s.countdown_finished_message);
      } else {
        $('countdown-section').classList.add('hidden');
      }

      renderCommittees(committees);
      renderAnnouncements(announcements);
      renderFaq(faq);
      renderSchedule(schedule);
      renderSecretariat(secretariat);
      renderSocials(s);
    } catch (err) {
      console.error(err);
      window.MFT.toast('Site içeriği yüklenemedi. Sayfayı yenileyin.', 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
