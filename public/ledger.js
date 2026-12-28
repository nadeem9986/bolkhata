/**
 * The ledger: data model, storage, statement CSV and backup import.
 *
 * Carried over from Nadeem's own app, nadeem9986/expense-tracker ("Money Ledger"):
 * the members/txns model, the localStorage shape, the CSV writer with its paise
 * rounding and its guard against a note that a spreadsheet would run as a
 * formula, and the backup file format ({app:"money-ledger", members, txns, images}).
 * That app stays the place to keep money-in and payment screenshots; BolKhata
 * writes entries it can read.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'bolkhata-v1';
  var APP_TAG = 'money-ledger';

  function defaults() {
    return { members: ['Me'], txns: [], theme: null };
  }

  function valid(state) {
    return (
      state &&
      Array.isArray(state.members) &&
      state.members.length >= 1 &&
      Array.isArray(state.txns)
    );
  }

  function load() {
    var raw = null;
    try {
      raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults();
      var state = JSON.parse(raw);
      if (valid(state)) {
        if (!state.theme) state.theme = null;
        return state;
      }
    } catch (error) {
      // fall through: the book that would not parse is kept below
    }
    // About to start from an empty book, so keep the copy that could not be read:
    // the next save writes over the stored one, and that would lose it for good.
    if (raw) {
      try {
        global.localStorage.setItem(STORAGE_KEY + '-unreadable', raw);
      } catch (error) {
        /* no room to keep it; the app still has to open */
      }
    }
    return defaults();
  }

  function save(state) {
    try {
      // Sample rows from ?seed=demo are there to fill a screenshot. They stay on the
      // screen and out of the book: a shared demo link used to leave five expenses
      // that looked exactly like the person's own.
      var book = {
        members: state.members,
        txns: (state.txns || []).filter(function (t) { return !t.demo; }),
        theme: state.theme === undefined ? null : state.theme,
      };
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(book));
      return true;
    } catch (error) {
      return false;
    }
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function today() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function balance(state, memberIndex) {
    return state.txns.reduce(function (sum, txn) {
      if (txn.m !== memberIndex) return sum;
      return sum + (txn.type === 'in' ? Number(txn.amount) : -Number(txn.amount));
    }, 0);
  }

  function addEntry(state, entry) {
    var txn = {
      id: uid(),
      m: Number(entry.m) || 0,
      type: entry.type === 'in' ? 'in' : 'spent',
      amount: Math.round(Number(entry.amount) * 100) / 100,
      note: String(entry.note || '').slice(0, 200),
      category: entry.category || 'other',
      date: entry.date || today(),
      ts: Date.now(),
      img: null,
      heard: entry.heard || null,
    };
    state.txns.push(txn);
    return txn;
  }

  /**
   * Same columns and same rounding as the Money Ledger statement, plus a
   * category column so the week can be read by category.
   */
  function statementCsv(state, memberIndex) {
    var rows = state.txns
      .filter(function (t) {
        return t.m === memberIndex;
      })
      .sort(function (a, b) {
        return a.date === b.date ? a.ts - b.ts : a.date < b.date ? -1 : 1;
      });

    var run = 0;
    var lines = ['date,type,note,amount,balance,has_screenshot,category'];
    var paise = function (n) {
      return Math.round(n * 100) / 100;
    };

    rows.forEach(function (t) {
      // Money is added in paise and written back rounded, so a statement never
      // carries float noise like 0.30000000000000004 into a spreadsheet.
      run = paise(run + (t.type === 'in' ? t.amount : -t.amount));
      var note = String(t.note || '').replace(/"/g, '""');
      // A note that starts with = + - @ (or a tab) opens as a formula, so it is
      // marked as plain text before it leaves the app.
      if (/^[=+\-@\t\r]/.test(note)) note = "'" + note;
      lines.push(
        [
          t.date,
          t.type === 'in' ? 'money in' : 'spent',
          '"' + note + '"',
          (t.type === 'in' ? '' : '-') + paise(t.amount),
          run,
          t.img ? 'yes' : 'no',
          t.category || 'other',
        ].join(',')
      );
    });

    return lines.join('\n');
  }

  /**
   * Reads a Money Ledger backup file. Screenshots in it are ignored (this app
   * does not store them), and the entries and people are merged in.
   */
  function importBackup(state, payload) {
    if (!payload || payload.app !== APP_TAG || !Array.isArray(payload.txns) || !Array.isArray(payload.members)) {
      throw new Error('That is not a Money Ledger backup file.');
    }
    var added = 0, skippedPeople = 0;
    // A name that is blank or only spaces would import as an empty person you cannot
    // tell apart from the others, so it is trimmed and an empty one is not added.
    payload.members.forEach(function (name) {
      var clean = String(name == null ? '' : name).trim().slice(0, 40);
      if (clean && state.members.indexOf(clean) === -1) state.members.push(clean);
    });
    var known = {};
    state.txns.forEach(function (t) {
      known[t.id] = true;
    });
    payload.txns.forEach(function (t) {
      if (known[t.id]) return;
      // An amount that is not a positive number is not money: -500 would read as a
      // spend that raises the balance, and "abc" would import as a zero entry.
      var amount = Math.abs(Number(t.amount));
      if (!isFinite(amount) || amount <= 0) return;
      var name = String(payload.members[t.m] == null ? '' : payload.members[t.m]).trim().slice(0, 40);
      var index = name ? state.members.indexOf(name) : -1;
      // An entry whose person is missing cannot be put on anybody: it used to land on the
      // first person in the book, so someone else's spending was charged to you. Dropped.
      if (index === -1) { skippedPeople += 1; return; }
      state.txns.push({
        id: t.id || uid(),
        m: index,
        type: t.type === 'in' ? 'in' : 'spent',
        amount: amount,
        note: String(t.note || ''),
        category: t.category || 'other',
        // A backup is a file from outside: only a plain date gets in, so nothing
        // that came out of it can end up as markup on the page.
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(t.date || '')) ? t.date : today(),
        ts: t.ts || Date.now(),
        img: null,
      });
      added += 1;
    });
    return { added: added, members: payload.members.length, skippedScreenshots: Object.keys(payload.images || {}).length, skippedPeople: skippedPeople };
  }

  function seedDemo(state) {
    var samples = [
      { amount: 200, type: 'spent', category: 'transport', note: 'auto ride', daysAgo: 0 },
      { amount: 100, type: 'spent', category: 'food', note: 'tiffin box', daysAgo: 1 },
      { amount: 1200, type: 'spent', category: 'bills', note: 'electricity bill', daysAgo: 2 },
      { amount: 50, type: 'spent', category: 'groceries', note: 'milk and bread', daysAgo: 3 },
      { amount: 300, type: 'spent', category: 'health', note: 'tablets', daysAgo: 5 },
    ];
    samples.forEach(function (s) {
      var d = new Date();
      d.setDate(d.getDate() - s.daysAgo);
      var m = String(d.getMonth() + 1).padStart(2, '0');
      var day = String(d.getDate()).padStart(2, '0');
      state.txns.push({
        id: uid(),
        m: 0,
        type: s.type,
        amount: s.amount,
        note: s.note,
        category: s.category,
        date: d.getFullYear() + '-' + m + '-' + day,
        ts: d.getTime(),
        img: null,
        heard: null,
        demo: true,
      });
    });
    return samples.length;
  }

  global.Ledger = {
    STORAGE_KEY: STORAGE_KEY,
    load: load,
    save: save,
    defaults: defaults,
    today: today,
    balance: balance,
    addEntry: addEntry,
    statementCsv: statementCsv,
    importBackup: importBackup,
    seedDemo: seedDemo,
  };
})(window);
