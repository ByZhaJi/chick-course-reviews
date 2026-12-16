(function () {
  'use strict';

  var encoder = new TextEncoder();
  var decoder = new TextDecoder();

  function mqttStr(s) {
    var b = encoder.encode(String(s));
    var out = new Uint8Array(2 + b.length);
    out[0] = (b.length >> 8) & 255;
    out[1] = b.length & 255;
    out.set(b, 2);
    return out;
  }

  function encVarint(n) {
    var out = [];
    do {
      var d = n % 128;
      n = Math.floor(n / 128);
      if (n > 0) d |= 128;
      out.push(d);
    } while (n > 0);
    return new Uint8Array(out);
  }

  function concat(parts) {
    var len = 0;
    for (var i = 0; i < parts.length; i++) len += parts[i].length;
    var out = new Uint8Array(len);
    var off = 0;
    for (var j = 0; j < parts.length; j++) {
      out.set(parts[j], off);
      off += parts[j].length;
    }
    return out;
  }

  function packet(typeByte, body) {
    return concat([new Uint8Array([typeByte]), encVarint(body.length), body]);
  }

  function randId() {
    try {
      if (window.crypto && window.crypto.randomUUID) {
        return window.crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      }
    } catch (e) {}
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  /**
   * 极简 MQTT 3.1.1 over WebSocket 客户端。
   * 只实现本项目需要的 CONNECT / SUBSCRIBE / PUBLISH(QoS 0) / PING。
   */
  function ChickMQTT(options) {
    options = options || {};
    this.url = options.url || 'wss://broker.emqx.io:8084/mqtt';
    this.clientId = options.clientId || ('chick-' + randId());
    this.keepalive = options.keepalive || 45;
    this.onMessage = null;
    this.onStatus = null;
    this.ws = null;
    this.connected = false;
    this.closed = false;
    this.topics = {};
    this.pid = 1;
    this._buf = new Uint8Array(0);
    this._reconnectTimer = null;
    this._pingTimer = null;
    this._retry = 0;
    this._connect();
  }

  ChickMQTT.prototype._status = function (s) {
    if (typeof this.onStatus === 'function') {
      try { this.onStatus(s); } catch (e) {}
    }
  };

  ChickMQTT.prototype._raw = function (bytes) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    try { this.ws.send(bytes); return true; } catch (e) { return false; }
  };

  ChickMQTT.prototype._connect = function () {
    var self = this;
    if (this.closed) return;
    this._status('connecting');
    try {
      this.ws = new WebSocket(this.url, ['mqtt']);
    } catch (e) {
      this._scheduleReconnect();
      return;
    }
    try { this.ws.binaryType = 'arraybuffer'; } catch (e) {}
    this.ws.onopen = function () { self._sendConnect(); };
    this.ws.onmessage = function (ev) {
      var d = ev.data;
      if (d instanceof Blob) {
        d.arrayBuffer().then(function (buf) { self._onData(new Uint8Array(buf)); }).catch(function () {});
      } else if (d instanceof ArrayBuffer) {
        self._onData(new Uint8Array(d));
      } else if (typeof d === 'string') {
        self._onData(encoder.encode(d));
      }
    };
    this.ws.onclose = function () { self._onDisconnect(); };
    this.ws.onerror = function () {};
  };

  ChickMQTT.prototype._scheduleReconnect = function () {
    var self = this;
    if (this.closed) return;
    if (this._reconnectTimer) return;
    var delay = Math.min(15000, 1500 * Math.pow(1.6, this._retry++));
    this._reconnectTimer = setTimeout(function () {
      self._reconnectTimer = null;
      self._connect();
    }, delay);
  };

  ChickMQTT.prototype._sendConnect = function () {
    var body = concat([
      mqttStr('MQTT'),
      new Uint8Array([4, 2, (this.keepalive >> 8) & 255, this.keepalive & 255]),
      mqttStr(this.clientId)
    ]);
    this._raw(packet(0x10, body));
  };

  ChickMQTT.prototype._onData = function (chunk) {
    this._buf = concat([this._buf, chunk]);
    while (this._buf.length >= 2) {
      var b = this._buf;
      var head = b[0];
      var mult = 1, len = 0, idx = 1, digit;
      var complete = false;
      while (idx < b.length) {
        digit = b[idx++];
        len += (digit & 127) * mult;
        if (!(digit & 128)) { complete = true; break; }
        mult *= 128;
        if (idx > 5) { this.close(); return; }
      }
      if (!complete) return;
      var total = idx + len;
      if (b.length < total) return;
      var body = b.slice(idx, total);
      this._buf = b.slice(total);
      this._handlePacket(head >> 4, head & 15, body);
    }
  };

  ChickMQTT.prototype._handlePacket = function (type, flags, body) {
    if (type === 2) { // CONNACK
      if (body.length >= 2 && body[1] === 0) {
        this.connected = true;
        this._retry = 0;
        var self = this;
        if (this._pingTimer) clearInterval(this._pingTimer);
        this._pingTimer = setInterval(function () {
          if (self.connected) self._raw(new Uint8Array([0xC0, 0]));
        }, Math.max(10000, (this.keepalive - 10) * 1000));
        var topics = Object.keys(this.topics);
        for (var i = 0; i < topics.length; i++) this._sendSubscribe(topics[i]);
        this._status('online');
      } else {
        this._status('error');
      }
      return;
    }
    if (type === 3) { // PUBLISH
      if (body.length < 2) return;
      var tlen = (body[0] << 8) | body[1];
      if (body.length < 2 + tlen) return;
      var topic = decoder.decode(body.slice(2, 2 + tlen));
      var pos = 2 + tlen;
      var qos = (flags >> 1) & 3;
      if (qos > 0) pos += 2;
      var payload = decoder.decode(body.slice(pos));
      if (typeof this.onMessage === 'function') {
        try { this.onMessage(topic, payload); } catch (e) {}
      }
    }
  };

  ChickMQTT.prototype._sendSubscribe = function (topic) {
    var pid = this.pid++;
    if (this.pid > 65535) this.pid = 1;
    var body = concat([
      new Uint8Array([(pid >> 8) & 255, pid & 255]),
      mqttStr(topic),
      new Uint8Array([0])
    ]);
    this._raw(packet(0x82, body));
  };

  ChickMQTT.prototype.subscribe = function (topic) {
    this.topics[topic] = true;
    if (this.connected) this._sendSubscribe(topic);
    return this;
  };

  ChickMQTT.prototype.publish = function (topic, payload, opts) {
    if (!this.connected) return false;
    opts = opts || {};
    var body = concat([
      mqttStr(topic),
      encoder.encode(payload == null ? '' : String(payload))
    ]);
    var head = 0x30 | (opts.retain ? 1 : 0);
    return this._raw(packet(head, body));
  };

  ChickMQTT.prototype._onDisconnect = function () {
    this.connected = false;
    if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
    this.ws = null;
    if (this.closed) return;
    this._status('offline');
    this._scheduleReconnect();
  };

  ChickMQTT.prototype.close = function () {
    this.closed = true;
    this.connected = false;
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
    try { if (this.ws) this.ws.close(); } catch (e) {}
    this.ws = null;
  };

  window.ChickMQTT = ChickMQTT;
})();
