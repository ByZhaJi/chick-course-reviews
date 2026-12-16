(function () {
  'use strict';

  var PRESENCE_TOPIC = 'chick/gzhu/course-reviews/presence/v1';
  var ANNOUNCE_TOPIC = 'chick/gzhu/course-reviews/announcement/v1';
  var HEARTBEAT_MS = 15000;
  var TTL_MS = 45000;

  function rid() {
    try {
      if (window.crypto && window.crypto.randomUUID) {
        return window.crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      }
    } catch (e) {}
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function create(options) {
    options = options || {};
    if (!window.ChickMQTT) return null;

    var myId = 'u-' + rid();
    var sessions = new Map();
    var mqtt = new window.ChickMQTT({ clientId: 'chick-p-' + rid() });

    function snapshot() {
      return Array.from(sessions.entries()).map(function (e) {
        return { id: e[0], first: e[1].first, last: e[1].last };
      }).sort(function (a, b) { return a.first - b.first; });
    }

    function emit() {
      var list = snapshot();
      if (typeof options.onCount === 'function') options.onCount(list.length, list);
      if (typeof options.onSessions === 'function') options.onSessions(list);
    }

    function heartbeat() {
      var now = Date.now();
      if (!sessions.has(myId)) sessions.set(myId, { first: now, last: now });
      else sessions.get(myId).last = now;
      mqtt.publish(PRESENCE_TOPIC, JSON.stringify({ id: myId, t: now }));
      emit();
    }

    function prune() {
      var now = Date.now();
      var changed = false;
      sessions.forEach(function (v, k) {
        if (now - v.last > TTL_MS) {
          sessions.delete(k);
          changed = true;
        }
      });
      if (changed) emit();
    }

    mqtt.onMessage = function (topic, payload) {
      if (topic === PRESENCE_TOPIC) {
        try {
          var m = JSON.parse(payload);
          if (!m || !m.id) return;
          if (m.leave) {
            if (sessions.delete(m.id)) emit();
            return;
          }
          var now = Date.now();
          var s = sessions.get(m.id);
          if (!s) sessions.set(m.id, { first: now, last: now });
          else s.last = now;
          emit();
        } catch (e) {}
      } else if (topic === ANNOUNCE_TOPIC) {
        if (typeof options.onAnnouncement === 'function') {
          try { options.onAnnouncement(payload || ''); } catch (e) {}
        }
      }
    };

    mqtt.onStatus = function (status) {
      if (typeof options.onStatus === 'function') {
        try { options.onStatus(status); } catch (e) {}
      }
      if (status === 'online') {
        mqtt.subscribe(PRESENCE_TOPIC);
        mqtt.subscribe(ANNOUNCE_TOPIC);
        heartbeat();
      }
    };

    mqtt.subscribe(PRESENCE_TOPIC);
    mqtt.subscribe(ANNOUNCE_TOPIC);

    sessions.set(myId, { first: Date.now(), last: Date.now() });
    emit();

    var hbTimer = setInterval(heartbeat, HEARTBEAT_MS);
    var prTimer = setInterval(prune, 3000);

    function leave() {
      try { mqtt.publish(PRESENCE_TOPIC, JSON.stringify({ id: myId, leave: true })); } catch (e) {}
    }
    window.addEventListener('pagehide', leave);
    window.addEventListener('beforeunload', leave);

    return {
      id: myId,
      getCount: function () { return sessions.size; },
      getSessions: snapshot,
      isConnected: function () { return mqtt.connected; },
      publishAnnouncement: function (text) {
        return mqtt.publish(ANNOUNCE_TOPIC, text, { retain: true });
      },
      clearAnnouncement: function () {
        return mqtt.publish(ANNOUNCE_TOPIC, '', { retain: true });
      },
      close: function () {
        leave();
        clearInterval(hbTimer);
        clearInterval(prTimer);
        mqtt.close();
      }
    };
  }

  window.ChickPresence = {
    create: create,
    PRESENCE_TOPIC: PRESENCE_TOPIC,
    ANNOUNCE_TOPIC: ANNOUNCE_TOPIC
  };
})();
