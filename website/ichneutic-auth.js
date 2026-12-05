/* Ichneutic website: accounts, demo requests and the private documentation, through Supabase.
   Settings come from site-config.js beside this file. Nothing here is secret: the anon key is
   public by design, and every table and file is protected by row-level security in Supabase. */
(function () {
  if (window.IchAuth) return;
  var SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
  var me = document.currentScript;
  var base = (me && me.src) ? me.src.replace(/[^\/]*$/, '') : location.href.replace(/[#?].*$/, '').replace(/[^\/]*$/, '');
  // Design files (.dc.html) while editing; short names once published (see SETUP.md).
  var DEV = /\.dc\.html$/i.test(decodeURIComponent(location.pathname));
  var PAGES = DEV
    ? { home: 'Ichneutic.dc.html', hunter: 'Ichneutic Site B.dc.html', cti: 'Ichneutic CTI.dc.html', account: 'Ichneutic Account.dc.html', docs: 'Ichneutic Library.dc.html?doc=docs', training: 'Ichneutic Library.dc.html?doc=training' }
    : { home: './', hunter: 'hunter.html', cti: 'cti.html', account: 'account.html', docs: 'docs.html', training: 'training.html' };
  var DOC_FILES = { docs: 'documentation.html', training: 'training.html' };
  var MESSAGES = {
    not_configured: 'Accounts and forms are not switched on yet: this site is not connected to its Supabase project. Add the project address and public key to site-config.js (see SETUP.md).',
    library: 'The sign-in service could not be loaded. Check your connection and reload the page.'
  };

  function load(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src; s.onload = res;
      s.onerror = function () { rej(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
  }

  var cfg = {}, client = null, failure = '';
  var ready = (async function () {
    if (!window.ICHNEUTIC_CONFIG) { try { await load(base + 'site-config.js'); } catch (e) { /* reported below */ } }
    cfg = window.ICHNEUTIC_CONFIG || {};
    var url = String(cfg.supabaseUrl || ''), key = String(cfg.supabaseAnonKey || '');
    if (!/^https:\/\/\S+/.test(url) || key.length < 20 || /YOUR[-_]/i.test(url + key)) { failure = 'not_configured'; return false; }
    if (!(window.supabase && window.supabase.createClient)) {
      try { await load(SUPABASE_JS); } catch (e) { failure = 'library'; return false; }
    }
    try {
      client = window.supabase.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    } catch (e) { failure = 'library'; return false; }
    return true;
  })();

  function page(name, params) {
    var u = new URL(PAGES[name] || PAGES.home, base);
    if (params) Object.keys(params).forEach(function (k) { if (params[k]) u.searchParams.set(k, params[k]); });
    return u.href;
  }
  function notReady() { return { ok: false, error: MESSAGES[failure] || 'Not available right now.' }; }
  function nice(e) {
    var m = (e && (e.message || e.error_description || e.error)) || String(e || '');
    if (/invalid login credentials/i.test(m)) return 'That email and password do not match an account.';
    if (/email not confirmed/i.test(m)) return 'Confirm your email address first, using the link we sent you.';
    if (/already registered|already been registered|already exists/i.test(m)) return 'An account with this email already exists. Sign in instead.';
    if (/rate limit|too many|security purposes/i.test(m)) return 'Too many attempts. Wait a minute, then try again.';
    if (/password should|weak password|at least/i.test(m)) return 'Choose a longer password: at least 12 characters.';
    if (/same password|different from the old/i.test(m)) return 'Choose a password you have not used for this account before.';
    if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Could not reach the server. Check your connection and try again.';
    if (/not found|object not found/i.test(m)) return 'This document has not been published yet.';
    return m || 'Something went wrong. Please try again.';
  }

  window.IchAuth = {
    ready: function () { return ready; },
    status: function () { return ready.then(function (ok) { return ok ? 'ok' : failure; }); },
    message: function (code) { return MESSAGES[code] || ''; },
    page: page,

    session: async function () {
      if (!(await ready)) return null;
      var r = await client.auth.getSession();
      return (r && r.data && r.data.session) || null;
    },
    onChange: function (cb) {
      var sub = null, dead = false;
      ready.then(function (ok) {
        if (!ok || dead) return;
        sub = client.auth.onAuthStateChange(function (ev, s) { cb(s, ev); }).data.subscription;
      });
      return function () { dead = true; if (sub) sub.unsubscribe(); };
    },

    signUp: async function (f) {
      if (!(await ready)) return notReady();
      var r = await client.auth.signUp({
        email: f.email, password: f.password,
        options: {
          emailRedirectTo: page('account', { confirmed: '1', next: f.next }),
          data: { full_name: f.full_name, organisation: f.organisation, job_title: f.job_title, country: f.country,
                  terms_accepted_at: new Date().toISOString(), terms_version: '2026-12' }
        }
      });
      if (r.error) return { ok: false, error: nice(r.error) };
      return { ok: true, session: r.data.session || null };
    },
    resend: async function (email, next) {
      if (!(await ready)) return notReady();
      var r = await client.auth.resend({ type: 'signup', email: email, options: { emailRedirectTo: page('account', { confirmed: '1', next: next }) } });
      return r.error ? { ok: false, error: nice(r.error) } : { ok: true };
    },
    signIn: async function (email, password) {
      if (!(await ready)) return notReady();
      var r = await client.auth.signInWithPassword({ email: email, password: password });
      if (r.error) return { ok: false, error: nice(r.error), unconfirmed: /not confirmed/i.test(r.error.message || '') };
      return { ok: true, session: r.data.session };
    },
    signOut: async function () {
      if (!(await ready)) return notReady();
      await client.auth.signOut();
      return { ok: true };
    },
    sendReset: async function (email) {
      if (!(await ready)) return notReady();
      var r = await client.auth.resetPasswordForEmail(email, { redirectTo: page('account', { mode: 'reset' }) });
      return r.error ? { ok: false, error: nice(r.error) } : { ok: true };
    },
    setPassword: async function (password) {
      if (!(await ready)) return notReady();
      var r = await client.auth.updateUser({ password: password });
      return r.error ? { ok: false, error: nice(r.error) } : { ok: true };
    },
    profile: async function () {
      if (!(await ready)) return null;
      var s = await this.session();
      if (!s) return null;
      var r = await client.from('profiles').select('full_name, organisation, job_title, country').eq('id', s.user.id).maybeSingle();
      return (r && r.data) || null;
    },

    // Saved and emailed by the demo-request Edge Function (supabase/functions/demo-request).
    requestDemo: async function (payload) {
      if (!(await ready)) return notReady();
      var r = await client.functions.invoke('demo-request', { body: payload });
      if (r.error) {
        var msg = 'Your request could not be sent. Please try again, or email demo@ichneutic.co.uk.';
        try { var j = await r.error.context.json(); if (j && j.error) msg = j.error; } catch (e) { /* keep default */ }
        return { ok: false, error: msg };
      }
      return { ok: true, emailed: !!(r.data && r.data.emailed_requester) };
    },

    // The documentation lives in a private Storage bucket: only a signed-in account can download it.
    loadDoc: async function (key) {
      if (!(await ready)) return notReady();
      var s = await this.session();
      if (!s) return { ok: false, error: 'signed_out' };
      var file = DOC_FILES[key];
      if (!file) return { ok: false, error: 'Unknown document.' };
      var r = await client.storage.from(cfg.docsBucket || 'private-docs').download(file);
      if (r.error) return { ok: false, error: 'Could not load this document. ' + nice(r.error) };
      var html = await r.data.text();
      // The page runs from a private copy, so point its runtime at this site's public support.js.
      html = html.split('./support.js').join(new URL('support.js', base).href);
      // Training links to the documentation by file name: send those to the members' docs page instead.
      html = html.split('href="Documentations.dc.html').join('target="_top" href="' + page('docs'));
      // The pages draw after load, so the browser cannot jump to #section by itself: do it once it exists.
      var jump = '<script>(function(){var id=decodeURIComponent((location.hash||"").slice(1));if(!id)return;var n=0,t=setInterval(function(){var el=document.getElementById(id);if(el){clearInterval(t);window.scrollTo(0,el.getBoundingClientRect().top+window.scrollY-20);}else if(++n>100)clearInterval(t);},100);})();<\/script>';
      html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, jump + '</body>') : html + jump;
      return { ok: true, html: html };
    }
  };
})();
