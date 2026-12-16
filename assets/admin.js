(function () {
  'use strict';

  // SHA-256 of the admin password (front-end gate for the static admin page)
  var ADMIN_HASH = '4997b07441a286bcef5accf39af1983dd464a294a4c6358c9fdb036a232387b5';
  var SESSION_KEY = 'chick_admin_ok';
  var ANNOUNCE_URL = 'https://ntfy.sh/chick_gzhu_ann_7c3f9e1a5b2d4c6e';
  var VISIT_URL = 'https://ntfy.sh/chick_gzhu_visits_7c3f9e1a5b2d4c6e';

  var lockScreen = document.getElementById('lock-screen');
  var lockForm = document.getElementById('lock-form');
  var lockInput = document.getElementById('lock-input');
  var lockError = document.getElementById('lock-error');
  var dashboard = document.getElementById('dashboard');
  var logoutBtn = document.getElementById('logout-btn');

  var onlineTopEl = document.getElementById('admin-online-top');
  var onlineEl = document.getElementById('admin-online');
  var totalEl = document.getElementById('admin-total');
  var recEl = document.getElementById('admin-rec');
  var teachersEl = document.getElementById('admin-teachers');
  var coursesEl = document.getElementById('admin-courses');
  var sourcesEl = document.getElementById('admin-sources');
  var sessionsBody = document.getElementById('sessions-body');
  var sessionStatus = document.getElementById('session-status');
  var trendCanvas = document.getElementById('trend-canvas');
  var annInput = document.getElementById('announce-text');
  var annBtn = document.getElementById('announce-btn');
  var clearBtn = document.getElementById('clear-ann-btn');
  var annStatus = document.getElementById('ann-status');
  var annCurrent = document.getElementById('ann-current');
  var adminPill = document.getElementById('admin-pill');
  var visitsBody = document.getElementById('visits-body');
  var visitsStatus = document.getElementById('visits-status');

  var started = false;
  var presence = null;
  var lastSessions = [];
  var visitsList = [];
  var history = [];
  var lastCount = 0;
  var sampleTimer = null;

  function sha256Hex(str) {
    var bytes = new TextEncoder().encode(str);
    return crypto.subtle.digest('SHA-256', bytes).then(function (buf) {
      return Array.from(new Uint8Array(buf)).map(function (b) {
        return b.toString(16).padStart(2, '0');
      }).join('');
    });
  }

  function showDashboard() {
    lockScreen.hidden = true;
    dashboard.hidden = false;
    logoutBtn.hidden = false;
    startDashboard();
  }

  lockForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var pw = lockInput.value;
    if (!pw) { lockError.textContent = '请输入密码'; return; }
    lockError.textContent = '';
    var fn = window.crypto && crypto.subtle && sha256Hex ? sha256Hex(pw) : Promise.reject(new Error('no crypto'));
    fn.then(function (hash) {
      if (hash === ADMIN_HASH) {
        try { sessionStorage.setItem(SESSION_KEY, '1'); } catch (e) {}
        lockInput.value = '';
        showDashboard();
      } else {
        lockError.textContent = '密码不正确';
        lockInput.select();
      }
    }).catch(function () {
      lockError.textContent = '当前环境不支持密码校验，请通过 HTTPS 访问';
    });
  });

  logoutBtn.addEventListener('click', function () {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    if (presence) presence.close();
    location.reload();
  });

  function formatTime(ts) {
    var d = new Date(ts);
    function p(n) { return n < 10 ? '0' + n : '' + n; }
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function metaCells(meta) {
    meta = meta || {};
    var ip = meta.ip ? escHtml(meta.ip) : '获取中…';
    var loc = [meta.loc, meta.isp].filter(Boolean).join(' · ');
    var device = meta.device ? escHtml(meta.device) : '获取中…';
    return '<td><div class="ip-main">' + ip + '</div>' +
      (loc ? '<div class="cell-sub">' + escHtml(loc) + '</div>' : '') + '</td>' +
      '<td>' + device + '</td>';
  }

  function renderSessions() {
    if (!sessionsBody) return;
    if (!lastSessions.length) {
      sessionsBody.innerHTML = '<tr><td colspan="5" class="hint">暂无在线用户</td></tr>';
      return;
    }
    var now = Date.now();
    sessionsBody.innerHTML = lastSessions.slice(0, 80).map(function (s) {
      var ago = Math.max(0, Math.round((now - s.last) / 1000));
      return '<tr>' +
        '<td class="session-id" title="' + escHtml(s.id) + '">' + escHtml(String(s.id).slice(0, 10)) + '</td>' +
        metaCells(s.meta) +
        '<td>' + formatTime(s.first) + '</td>' +
        '<td>' + ago + ' 秒前</td>' +
        '</tr>';
    }).join('');
  }

  function formatDateTime(ts) {
    var d = new Date(ts);
    function p(n) { return n < 10 ? '0' + n : '' + n; }
    return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
      p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }

  function renderVisits() {
    if (!visitsBody) return;
    if (!visitsList.length) {
      visitsBody.innerHTML = '<tr><td colspan="4" class="hint">暂无访客记录</td></tr>';
      return;
    }
    visitsBody.innerHTML = visitsList.slice(0, 120).map(function (v) {
      var meta = { ip: v.ip, loc: v.loc, isp: v.isp, device: v.device };
      var ref = '';
      if (v.ref) {
        try { ref = new URL(v.ref).host; } catch (e) { ref = String(v.ref).slice(0, 40); }
      }
      return '<tr>' +
        '<td class="session-id">' + escHtml(formatDateTime(v.t)) + '</td>' +
        metaCells(meta) +
        '<td>' + escHtml(ref || '直接访问') + '</td>' +
        '</tr>';
    }).join('');
  }

  function fetchVisits() {
    if (!window.fetch) return;
    fetch(VISIT_URL + '/json?poll=1&since=12h', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.text();
      })
      .then(function (txt) {
        var list = [];
        String(txt || '').split('\n').forEach(function (line) {
          if (!line.trim()) return;
          try {
            var o = JSON.parse(line);
            if (!o || o.event !== 'message' || typeof o.message !== 'string') return;
            var v = JSON.parse(o.message);
            if (!v || !v.t) return;
            list.push(v);
          } catch (e) {}
        });
        list.sort(function (a, b) { return b.t - a.t; });
        visitsList = list;
        renderVisits();
        if (visitsStatus) visitsStatus.textContent = '最近 12 小时共 ' + visitsList.length + ' 次访问';
      })
      .catch(function () {
        if (visitsStatus) visitsStatus.textContent = '读取访客记录失败，稍后自动重试';
      });
  }

  function fetchCurrentAnnouncement() {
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
        if (latest === '__CLEAR__') latest = '';
        if (annCurrent) annCurrent.textContent = '当前公告：' + (latest || '无');
      })
      .catch(function () {});
  }

  function drawTrend() {
    if (!trendCanvas || !trendCanvas.getContext) return;
    var c = trendCanvas;
    var ctx = c.getContext('2d');
    var dpr = window.devicePixelRatio || 1;
    var w = c.clientWidth || 360;
    var h = 140;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var padL = 28, padR = 10, padT = 12, padB = 22;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;
    var data = history.length ? history : [0];
    var maxVal = Math.max.apply(null, data.concat([3]));
    maxVal = Math.ceil(maxVal * 1.15);
    if (maxVal < 3) maxVal = 3;

    // grid
    ctx.strokeStyle = '#ece5d2';
    ctx.lineWidth = 1;
    ctx.font = '10px -apple-system, "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#9a9b8c';
    for (var g = 0; g <= 2; g++) {
      var gy = padT + (plotH * g) / 2;
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(w - padR, gy);
      ctx.stroke();
      ctx.fillText(String(Math.round(maxVal * (1 - g / 2))), 4, gy + 3);
    }

    function px(i) {
      if (data.length === 1) return padL;
      return padL + (plotW * i) / (data.length - 1);
    }
    function py(v) {
      return padT + plotH - (plotH * v) / maxVal;
    }

    // area fill
    var grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    grad.addColorStop(0, 'rgba(224, 178, 65, 0.35)');
    grad.addColorStop(1, 'rgba(224, 178, 65, 0.02)');
    ctx.beginPath();
    ctx.moveTo(px(0), padT + plotH);
    for (var i = 0; i < data.length; i++) ctx.lineTo(px(i), py(data[i]));
    ctx.lineTo(px(data.length - 1), padT + plotH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // line
    ctx.beginPath();
    for (var j = 0; j < data.length; j++) {
      var x = px(j), y = py(data[j]);
      if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#d6a235';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // last point
    if (data.length) {
      var lx = px(data.length - 1), ly = py(data[data.length - 1]);
      ctx.beginPath();
      ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#c88a1a';
      ctx.fill();
      ctx.strokeStyle = '#fffdf7';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function updateMeta() {
    var items = (window.CHICK_DATA && window.CHICK_DATA.items) || [];
    if (!items.length) {
      if (totalEl) totalEl.textContent = 4869;
      if (recEl) recEl.textContent = 1945;
      if (teachersEl) teachersEl.textContent = 917;
      if (coursesEl) coursesEl.textContent = 758;
      if (sourcesEl) sourcesEl.textContent = 2;
      return;
    }
    var t = {}, c = {}, src = {};
    var rec = 0;
    items.forEach(function (it) {
      if (it[1]) t[it[1]] = 1;
      if (it[2]) c[it[2]] = 1;
      if (it[0]) src[it[0]] = 1;
      if (it[11] === 1 || it[11] === '1') rec++;
    });
    if (totalEl) totalEl.textContent = items.length;
    if (recEl) recEl.textContent = rec;
    if (teachersEl) teachersEl.textContent = Object.keys(t).length;
    if (coursesEl) coursesEl.textContent = Object.keys(c).length;
    if (sourcesEl) sourcesEl.textContent = Object.keys(src).length;
  }

  function startDashboard() {
    if (started) return;
    started = true;
    updateMeta();

    if (window.ChickPresence) {
      presence = window.ChickPresence.create({
        onCount: function (n) {
          lastCount = n;
          if (onlineEl) onlineEl.textContent = n;
          if (onlineTopEl) onlineTopEl.textContent = n;
          if (sessionStatus) sessionStatus.textContent = '实时连接正常';
          if (adminPill) adminPill.classList.remove('offline');
        },
        onSessions: function (list) {
          lastSessions = list;
          renderSessions();
        },
        onAnnouncement: function (text) {
          text = String(text || '').trim();
          if (annCurrent) annCurrent.textContent = '当前公告：' + (text || '无');
        },
        onStatus: function (status) {
          if (adminPill) adminPill.classList.toggle('offline', status !== 'online');
          if (sessionStatus) {
            sessionStatus.textContent = status === 'online' ? '实时连接正常' :
              (status === 'connecting' ? '正在连接实时服务…' : '实时服务已断开，正在重连…');
          }
        }
      });
    }

    history = [0];
    drawTrend();
    sampleTimer = setInterval(function () {
      history.push(lastCount);
      if (history.length > 37) history.shift();
      drawTrend();
    }, 5000);
    setInterval(renderSessions, 3000);
    window.addEventListener('resize', drawTrend);

    annBtn.addEventListener('click', function () {
      var text = (annInput.value || '').trim();
      if (!text) {
        if (annStatus) annStatus.textContent = '请输入公告内容';
        return;
      }
      if (annStatus) annStatus.textContent = '发布中…';
      fetch(ANNOUNCE_URL, { method: 'POST', body: text })
        .then(function (r) {
          if (!r.ok) throw new Error('http ' + r.status);
          return r.json();
        })
        .then(function () {
          var pushed = !!(presence && presence.isConnected() && presence.publishAnnouncement(text));
          if (annStatus) annStatus.textContent = pushed ? '已发布 ✓（已实时推送）' : '已发布 ✓（访客将在 15 秒内看到）';
          if (annCurrent) annCurrent.textContent = '当前公告：' + text;
        })
        .catch(function (e) {
          if (annStatus) annStatus.textContent = '发布失败：' + (e && e.message ? e.message : '网络异常');
        });
    });

    clearBtn.addEventListener('click', function () {
      if (annStatus) annStatus.textContent = '清除中…';
      fetch(ANNOUNCE_URL, { method: 'POST', body: '__CLEAR__' })
        .then(function (r) {
          if (!r.ok) throw new Error('http ' + r.status);
          return r.json();
        })
        .then(function () {
          if (presence && presence.isConnected()) presence.clearAnnouncement();
          if (annStatus) annStatus.textContent = '已清除公告 ✓';
          if (annCurrent) annCurrent.textContent = '当前公告：无';
        })
        .catch(function (e) {
          if (annStatus) annStatus.textContent = '清除失败：' + (e && e.message ? e.message : '网络异常');
        });
    });

    fetchCurrentAnnouncement();
    setInterval(fetchCurrentAnnouncement, 15000);
    fetchVisits();
    setInterval(fetchVisits, 15000);
  }

  // auto unlock for current tab session
  var already = false;
  try { already = sessionStorage.getItem(SESSION_KEY) === '1'; } catch (e) {}
  if (already) showDashboard();
})();
