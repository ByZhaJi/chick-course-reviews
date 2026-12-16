(function () {
  'use strict';

  var cached = null;
  var ipPromise = null;
  var devicePromise = null;

  function parseBrowser(ua) {
    var m;
    if ((m = ua.match(/MicroMessenger\/([\d.]+)/i))) return '微信 ' + m[1].split('.')[0];
    if ((m = ua.match(/Edg\/([\d.]+)/i))) return 'Edge ' + m[1].split('.')[0];
    if ((m = ua.match(/OPR\/([\d.]+)/i))) return 'Opera ' + m[1].split('.')[0];
    if ((m = ua.match(/Firefox\/([\d.]+)/i))) return 'Firefox ' + m[1].split('.')[0];
    if ((m = ua.match(/Chrome\/([\d.]+)/i))) return 'Chrome ' + m[1].split('.')[0];
    if ((m = ua.match(/Version\/([\d.]+).*Safari/i))) return 'Safari ' + m[1].split('.')[0];
    return '未知浏览器';
  }

  function parseOS(ua) {
    var m;
    if (/Windows NT 10\.0/.test(ua)) return 'Windows 10/11';
    if (/Windows NT 6\.3/.test(ua)) return 'Windows 8.1';
    if (/Windows NT 6\.1/.test(ua)) return 'Windows 7';
    if ((m = ua.match(/Android\s+([\d.]+)/i))) return 'Android ' + m[1].split('.')[0];
    if (/iPhone|iPad|iPod/.test(ua)) {
      var im = ua.match(/OS\s+(\d+)[._](\d+)/i);
      return 'iOS' + (im ? ' ' + im[1] + '.' + im[2] : '');
    }
    if (/Mac OS X/.test(ua)) return 'macOS';
    if (/HarmonyOS/i.test(ua)) return 'HarmonyOS';
    if (/Linux/.test(ua)) return 'Linux';
    return '未知系统';
  }

  function parseModel(ua) {
    var am = ua.match(/Android\s+[\d.]+;\s*([^;)]+?)(?:\s+Build|\))/i);
    if (am) {
      var model = am[1].trim();
      if (!/^[a-z]{2}-[a-z]{2}$/i.test(model)) return model;
    }
    var ip = ua.match(/\((iPhone|iPad|iPod)[^)]*\)/);
    if (ip) return ip[1];
    return '';
  }

  function getDevice() {
    if (devicePromise) return devicePromise;
    devicePromise = new Promise(function (resolve) {
      var ua = navigator.userAgent || '';
      var info = {
        model: parseModel(ua),
        platform: '',
        os: parseOS(ua),
        browser: parseBrowser(ua),
        mobile: /Mobi|Android|iPhone|iPad/i.test(ua)
      };
      var uad = navigator.userAgentData;
      var done = false;
      function finish() {
        if (done) return;
        done = true;
        var modelPart = info.model ||
          (info.platform && !String(info.os || '').toLowerCase().startsWith(info.platform.toLowerCase()) ? info.platform : '');
        info.device = [modelPart, info.os, info.browser]
          .filter(Boolean).join(' · ') || '未知设备';
        resolve(info);
      }
      if (uad && typeof uad.getHighEntropyValues === 'function') {
        var timer = setTimeout(finish, 1300);
        try {
          uad.getHighEntropyValues(['model', 'platform', 'platformVersion']).then(function (v) {
            clearTimeout(timer);
            if (v) {
              if (v.platform) info.platform = String(v.platform);
              if (v.model) info.model = String(v.model);
              if (v.platform && (!info.os || info.os === '未知系统')) {
                var pv = (v.platformVersion || '').split('.')[0];
                info.os = String(v.platform) + (pv ? ' ' + pv : '');
              }
            }
            finish();
          }).catch(function () { clearTimeout(timer); finish(); });
        } catch (e) { clearTimeout(timer); finish(); }
      } else {
        finish();
      }
    });
    return devicePromise;
  }

  function getIP() {
    if (ipPromise) return ipPromise;
    ipPromise = fetchJson('https://api.ip.sb/geoip', 3500).then(function (j) {
      if (!j || !j.ip) throw new Error('bad response');
      return {
        ip: String(j.ip),
        loc: [j.country, j.region, j.city].filter(Boolean).join(' '),
        isp: String(j.isp || j.organization || '')
      };
    }).catch(function () {
      return fetchJson('https://ipinfo.io/json', 2500).then(function (j) {
        if (!j || !j.ip) throw new Error('bad response');
        return {
          ip: String(j.ip),
          loc: [j.country, j.region, j.city].filter(Boolean).join(' '),
          isp: String(j.org || '')
        };
      });
    }).catch(function () {
      return fetchJson('https://api.bigdatacloud.net/data/client-ip', 2500).then(function (j) {
        if (!j || !j.ipString) throw new Error('bad response');
        return { ip: String(j.ipString), loc: '', isp: '' };
      });
    }).catch(function () {
      return {};
    });
    return ipPromise;
  }

  function fetchJson(url, ms) {
    return new Promise(function (resolve, reject) {
      if (!window.fetch) { reject(new Error('no fetch')); return; }
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        reject(new Error('timeout'));
      }, ms);
      fetch(url, { cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('http ' + r.status);
          return r.json();
        })
        .then(function (j) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(j);
        })
        .catch(function (e) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          reject(e);
        });
    });
  }

  function get() {
    if (cached) return Promise.resolve(cached);
    return Promise.all([getDevice(), getIP()]).then(function (res) {
      var d = res[0] || {};
      var ip = res[1] || {};
      var device = [d.model || d.platform, d.os, d.browser].filter(Boolean).join(' · ') || '未知设备';
      cached = {
        ip: ip.ip || '',
        loc: ip.loc || '',
        isp: ip.isp || '',
        device: device,
        model: d.model || '',
        platform: d.platform || '',
        os: d.os || '',
        browser: d.browser || '',
        mobile: !!d.mobile,
        ref: (document.referrer || '').slice(0, 160),
        lang: navigator.language || '',
        screen: window.screen ? (window.screen.width + '×' + window.screen.height) : ''
      };
      return cached;
    });
  }

  window.ChickVisitor = { get: get };
})();
