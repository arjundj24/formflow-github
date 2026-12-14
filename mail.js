'use strict';
/* ============================================================
   mail.js — actually send mail.

   The app used to say "no email sending, share the link yourself". That is a
   real limit with a real fix: SMTP over TLS. No npm dependency — Node's own
   tls/net/crypto are enough for AUTH PLAIN over an implicit-TLS connection,
   which is what Resend, Brevo, Mailgun, Postmark, SendGrid and SES all speak.

   Configuration (environment, never in the repo):
     FF_SMTP_URL   smtps://user:password@host:465
     FF_MAIL_FROM  FormFlow <you@yourdomain.edu>

   If FF_SMTP_URL is absent, sending is reported as "not configured" — the app
   says so plainly instead of pretending an email went out.
   ============================================================ */

const tls = require('tls');
const os = require('os');
const crypto = require('crypto');

function parseSmtpUrl(raw, env) {
  if (!raw) return null;
  let u;
  try { u = new URL(raw); } catch (e) { return null; }
  const secure = u.protocol === 'smtps:' || u.protocol === 'smtp+ssl:';
  /* STARTTLS on a plaintext port is the default for smtp://, but a local
     relay or a test sink may not offer it. FF_SMTP_STARTTLS=0 says so
     explicitly rather than making the client guess. */
  const starttlsOverride = env && String(env.FF_SMTP_STARTTLS || '') !== ''
    ? String(env.FF_SMTP_STARTTLS) !== '0' : null;
  const port = Number(u.port || (secure ? 465 : 587));
  return {
    host: u.hostname,
    port,
    secure,
    user: decodeURIComponent(u.username || ''),
    pass: decodeURIComponent(u.password || ''),
    starttls: starttlsOverride === null ? !secure : starttlsOverride
  };
}

/* Minimal SMTP conversation. Every step is awaited against the server's reply
   code, so a failure is reported with the server's own words rather than a
   generic "mail failed". */
function smtpSend(cfg, { from, to, subject, text, html }) {
  return new Promise((resolve, reject) => {
    const clientId = os.hostname().replace(/[^A-Za-z0-9.-]/g, '') || 'formflow';
    const messageId = '<' + crypto.randomBytes(12).toString('hex') + '@' + (addrOnly(from).split('@')[1] || 'formflow.local') + '>';
    const boundary = 'ff-' + crypto.randomBytes(8).toString('hex');
    const body = [
      `From: ${from}`,
      `To: ${to}`,
      `Subject: ${encodeHeader(subject)}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: ${messageId}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrap76(Buffer.from(text || '', 'utf8').toString('base64')),
      `--${boundary}`,
      'Content-Type: text/html; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrap76(Buffer.from(html || text || '', 'utf8').toString('base64')),
      `--${boundary}--`,
      ''
    ].join('\r\n');

    const steps = [];
    let socket;
    let buffer = '';
    let done = false;
    const finish = (err, info) => {
      if (done) return;
      done = true;
      try { socket && socket.end('QUIT\r\n'); } catch (e) {}
      try { socket && socket.destroy(); } catch (e) {}
      err ? reject(err) : resolve(info);
    };

    const onData = (chunk) => {
      buffer += chunk.toString('utf8');
      let idx;
      while ((idx = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        steps.push(line);
        if (!/^\d{3} /.test(line)) continue;          /* continuation line */
        const code = Number(line.slice(0, 3));
        const text = line.slice(4);
        const next = stepQueue.shift();
        if (!next) continue;
        if (code >= 400) return finish(new Error(`SMTP ${code}: ${text}`));
        try { next(text); } catch (e) { finish(e); }
      }
    };

    /* Build the script as a queue of replies → commands, so the conversation
       cannot get ahead of itself. */
    const stepQueue = [];
    const expect = (fn) => stepQueue.push(fn);
    const send = (cmd) => { socket.write(cmd + '\r\n'); };

    socket = cfg.secure
      ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host, timeout: 15000 })
      : require('net').connect({ host: cfg.host, port: cfg.port, timeout: 15000 });
    socket.setTimeout(15000);
    socket.on('timeout', () => finish(new Error('SMTP timed out after 15s')));
    socket.on('error', (e) => finish(e));
    socket.on('data', onData);

    const afterConnect = () => {
      expect(() => send('EHLO ' + clientId));
      expect(() => {
        if (cfg.starttls) send('STARTTLS');
        else if (cfg.user) send('AUTH PLAIN ' + Buffer.from('\u0000' + cfg.user + '\u0000' + cfg.pass).toString('base64'));
        else send('MAIL FROM:<' + addrOnly(from) + '>');
      });
      if (cfg.starttls) expect(() => {
        socket.removeListener('data', onData);
        const secured = tls.connect({ socket, servername: cfg.host }, () => {
          socket = secured;
          socket.on('data', onData);
          socket.setTimeout(15000);
          send('EHLO ' + clientId);
        });
        secured.on('error', (e) => finish(e));
      });
      if (cfg.starttls) expect(() => send('AUTH PLAIN ' + Buffer.from('\u0000' + cfg.user + '\u0000' + cfg.pass).toString('base64')));
      expect(() => send('MAIL FROM:<' + addrOnly(from) + '>'));
      expect(() => send('RCPT TO:<' + addrOnly(to) + '>'));
      expect(() => send('DATA'));
      expect(() => {
        send(body + '\r\n.');
      });
      expect(() => finish(null, { messageId }));
    };

    if (cfg.secure) socket.once('secureConnect', afterConnect);
    else socket.once('connect', afterConnect);
  });
}

function addrOnly(s) {
  const m = String(s || '').match(/<([^>]+)>/);
  return (m ? m[1] : String(s || '')).trim();
}
function encodeHeader(s) {
  const v = String(s || '');
  return /^[\x20-\x7e]*$/.test(v) ? v : '=?UTF-8?B?' + Buffer.from(v, 'utf8').toString('base64') + '?=';
}
function wrap76(b64) {
  const out = [];
  for (let i = 0; i < b64.length; i += 76) out.push(b64.slice(i, i + 76));
  return out.join('\r\n');
}

/* ---------- the sending API the app uses ---------- */
function mailer(env) {
  const cfg = parseSmtpUrl(env.FF_SMTP_URL, env);
  const from = env.FF_MAIL_FROM || '';
  const sent = [];                        /* for the organiser's own audit trail */
  return {
    configured: !!(cfg && from),
    reason: !env.FF_SMTP_URL ? 'FF_SMTP_URL is not set' : (!from ? 'FF_MAIL_FROM is not set' : null),
    from,
    async send({ to, subject, text, html }) {
      if (!this.configured) throw Object.assign(new Error('Email is not configured on this server: ' + this.reason), { code: 'mail-not-configured' });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(to || ''))) throw Object.assign(new Error('That is not an email address: ' + to), { code: 'bad-recipient' });
      const info = await smtpSend(cfg, { from, to, subject, text, html });
      sent.push({ to, subject, at: new Date().toISOString(), messageId: info.messageId });
      if (sent.length > 200) sent.shift();
      return info;
    },
    recent: () => sent.slice(-20).reverse()
  };
}

module.exports = { mailer, parseSmtpUrl, smtpSend };
