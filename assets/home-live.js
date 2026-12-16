(function () {
  'use strict';

  var ANNOUNCE_URL = 'https://ntfy.sh/chick_gzhu_ann_7c3f9e1a5b2d4c6e';

  var countEl = document.getElementById('online-count');
  var pill = document.getElementById('online-pill');
  var annEl = document.getElementById('announcement');
  var annText = document.getElementById('announcement-text');
  var closeBtn = document.getElementById('announcement-close');
  var dismissed = '';

  function applyAnnouncement(text) {
    text = String(text || '').trim();
    if (!annEl) return;
    if (!text || text === '__CLEAR__') {
      annEl.hidden = true;
      dismissed = '';
      return;
    }
    if (text === dismissed) return;
    if (annText) annText.textContent = text;
    annEl.hidden = false;
  }

  function fetchLatestAnnouncement() {
    if (!window.fetch) return;
    fetch(ANNOUNCE_URL + '/json?poll=1&since=24h', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.text();
      })
      .then(function (txt) {
        var latest = '';
        String(txt || '').split('\n').forEach(function (line) {
          if (!line.trim()) return;
          try {
            var o = JSON.parse(line);
            if (o && o.event === 'message' && typeof o.message === 'string') latest = o.message;
          } catch (e) {}
        });
        applyAnnouncement(latest);
      })
      .catch(function () {});
  }

  if (window.ChickPresence) {
    window.ChickPresence.create({
      onCount: function (n) {
        if (countEl) countEl.textContent = n;
      },
      onAnnouncement: applyAnnouncement,
      onStatus: function (status) {
        if (pill) pill.classList.toggle('offline', status !== 'online');
      }
    });
  }

  fetchLatestAnnouncement();
  setInterval(fetchLatestAnnouncement, 15000);

  if (closeBtn) {
    closeBtn.addEventListener('click', function () {
      dismissed = annText ? annText.textContent : '';
      if (annEl) annEl.hidden = true;
    });
  }
})();
