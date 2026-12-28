/* BolKhata front end. No build step, no framework: this file plus ledger.js. */
(function () {
  'use strict';

  var state = Ledger.load();
  var draft = null;
  var recorder = null;
  var chunks = [];
  var startedAt = 0;
  var timer = null;

  var $ = function (id) {
    return document.getElementById(id);
  };

  var els = {
    providerBadge: $('providerBadge'),
    speakLang: $('speakLang'),
    summaryLang: $('summaryLang'),
    micBtn: $('micBtn'),
    micState: $('micState'),
    listenError: $('listenError'),
    textForm: $('textForm'),
    textInput: $('textInput'),
    draftCard: $('draftCard'),
    draftBadge: $('draftBadge'),
    draftHeard: $('draftHeard'),
    draftNotes: $('draftNotes'),
    draftForm: $('draftForm'),
    draftAmount: $('draftAmount'),
    draftDirection: $('draftDirection'),
    draftCategory: $('draftCategory'),
    draftPerson: $('draftPerson'),
    draftNote: $('draftNote'),
    draftDate: $('draftDate'),
    discardBtn: $('discardBtn'),
    weekTotal: $('weekTotal'),
    entryList: $('entryList'),
    summaryBtn: $('summaryBtn'),
    summaryOut: $('summaryOut'),
    summaryText: $('summaryText'),
    summaryAudio: $('summaryAudio'),
    summaryNotes: $('summaryNotes'),
    csvBtn: $('csvBtn'),
    importInput: $('importInput'),
    peopleList: $('peopleList'),
    personForm: $('personForm'),
    personName: $('personName'),
  };

  var CATEGORY_WORDS = {
    food: 'Food',
    transport: 'Transport',
    groceries: 'Groceries',
    bills: 'Bills',
    health: 'Health',
    rent: 'Rent',
    fun: 'Fun',
    shopping: 'Shopping',
    other: 'Other',
  };

  function rupees(value) {
    return '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(value || 0));
  }

  function showError(message) {
    els.listenError.textContent = message;
    els.listenError.hidden = !message;
  }

  function weekTotal() {
    var from = new Date();
    from.setDate(from.getDate() - 6);
    var key =
      from.getFullYear() +
      '-' +
      String(from.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(from.getDate()).padStart(2, '0');
    return state.txns.reduce(function (sum, txn) {
      if (txn.type === 'in' || txn.date < key) return sum;
      return sum + Number(txn.amount || 0);
    }, 0);
  }

  function render() {
    els.weekTotal.textContent = rupees(weekTotal());

    var sorted = state.txns.slice().sort(function (a, b) {
      return a.date === b.date ? b.ts - a.ts : a.date < b.date ? 1 : -1;
    });

    if (!sorted.length) {
      els.entryList.innerHTML = '<p class="empty">Nothing logged yet. Tap the mic and say what you spent.</p>';
    } else {
      els.entryList.innerHTML = sorted
        .slice(0, 40)
        .map(function (txn) {
          var person = state.members[txn.m] || state.members[0];
          var sign = txn.type === 'in' ? '+' : '−';
          return (
            '<div class="entry">' +
            '<div><div class="cat">' +
            (CATEGORY_WORDS[txn.category] || 'Other') +
            '</div><div class="when">' +
            escapeHtml(txn.date) +
            ' · ' +
            person +
            '</div></div>' +
            '<div class="what">' +
            escapeHtml(txn.note || '(no note)') +
            '</div>' +
            '<div class="amt ' +
            (txn.type === 'in' ? 'in' : '') +
            '">' +
            sign +
            rupees(txn.amount).slice(1) +
            '</div>' +
            '</div>'
          );
        })
        .join('');
    }

    els.peopleList.innerHTML = state.members
      .map(function (name, index) {
        var balance = Ledger.balance(state, index);
        return (
          '<span class="person">' +
          escapeHtml(name) +
          ' · <b>' +
          rupees(balance) +
          '</b></span>'
        );
      })
      .join('');

    els.draftPerson.innerHTML = state.members
      .map(function (name, index) {
        return '<option value="' + index + '">' + escapeHtml(name) + '</option>';
      })
      .join('');
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function persist() {
    if (!Ledger.save(state)) showError('This browser will not let the app save. Check private-mode settings.');
  }

  function health() {
    fetch('/api/health')
      .then(function (response) {
        return response.json();
      })
      .then(function (info) {
        if (info.live) {
          els.providerBadge.textContent = 'Sarvam live · ' + info.models.stt;
          els.providerBadge.className = 'badge badge-live';
        } else {
          els.providerBadge.textContent = 'Stub mode · no Sarvam key';
          els.providerBadge.className = 'badge badge-stub';
          els.providerBadge.title = 'Paste SARVAM_API_KEY into .env and restart to use the real models.';
        }
      })
      .catch(function () {
        els.providerBadge.textContent = 'server not reachable';
        els.providerBadge.className = 'badge badge-stub';
      });
  }

  /* ---------------- listening ---------------- */

  function setRecording(on) {
    els.micBtn.classList.toggle('recording', on);
    els.micState.textContent = on ? 'Listening… tap to stop' : 'Tap to speak';
  }

  function startRecording() {
    showError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError('This browser has no microphone access. Type the sentence instead.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then(function (stream) {
        chunks = [];
        recorder = new MediaRecorder(stream, { mimeType: pickMime() });
        recorder.ondataavailable = function (event) {
          if (event.data && event.data.size) chunks.push(event.data);
        };
        recorder.onstop = function () {
          stream.getTracks().forEach(function (track) {
            track.stop();
          });
          clearInterval(timer);
          setRecording(false);
          var blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          if (blob.size < 1200) {
            showError('That was too short to read. Hold the mic a little longer.');
            return;
          }
          sendAudio(blob);
        };
        recorder.start();
        startedAt = Date.now();
        setRecording(true);
        timer = setInterval(function () {
          var seconds = Math.round((Date.now() - startedAt) / 1000);
          els.micState.textContent = 'Listening… ' + seconds + 's · tap to stop';
          if (seconds >= 30) stopRecording();
        }, 250);
      })
      .catch(function (error) {
        showError(
          'The microphone was refused (' + error.name + '). Allow it in the browser, or type the sentence.'
        );
      });
  }

  function pickMime() {
    var options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    for (var i = 0; i < options.length; i += 1) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(options[i])) return options[i];
    }
    return '';
  }

  function stopRecording() {
    if (recorder && recorder.state === 'recording') recorder.stop();
  }

  function sendAudio(blob) {
    els.micState.textContent = 'Reading it…';
    var reader = new FileReader();
    reader.onload = function () {
      var base64 = String(reader.result).split(',')[1] || '';
      post('/api/voice', {
        audioBase64: base64,
        mimeType: blob.type || 'audio/webm',
        language: els.speakLang.value,
      });
    };
    reader.readAsDataURL(blob);
  }

  function sendText(text) {
    els.micState.textContent = 'Reading it…';
    post('/api/voice', { typedText: text, language: els.speakLang.value });
  }

  function post(url, body) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then(function (response) {
        return response.json().then(function (data) {
          if (!response.ok) throw new Error((data.error && data.error.message) || 'The server said no.');
          return data;
        });
      })
      .then(function (data) {
        els.micState.textContent = 'Tap to speak';
        if (url === '/api/voice') showDraft(data);
        else showSummary(data);
      })
      .catch(function (error) {
        els.micState.textContent = 'Tap to speak';
        showError(error.message);
      });
  }

  /* ---------------- the entry under review ---------------- */

  function showDraft(result) {
    if (!result.entry) {
      showError((result.notes && result.notes[0]) || 'Nothing was heard in that clip.');
      return;
    }
    draft = result;
    var entry = result.entry;

    els.draftHeard.textContent = result.transcript;
    els.draftAmount.value = entry.amount || '';
    els.draftDirection.value = entry.direction || 'spent';
    els.draftCategory.value = entry.category || 'other';
    els.draftNote.value = entry.note || '';
    els.draftDate.value = Ledger.today();

    var label = result.entryProvider === 'sarvam' ? 'read by ' + (result.models.chat || 'the chat model') : 'read by the ' + (result.entryProvider === 'stub' ? 'stub' : 'rules parser');
    els.draftBadge.textContent = label;
    els.draftBadge.className = 'badge ' + (result.entryProvider === 'sarvam' ? 'badge-live' : 'badge-stub');

    els.draftNotes.innerHTML = (result.notes || [])
      .map(function (note) {
        return '<p>' + escapeHtml(note) + '</p>';
      })
      .join('');

    els.draftCard.hidden = false;
    els.draftAmount.focus();
    els.draftCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function saveDraft(event) {
    event.preventDefault();
    if (!draft) return;
    var amount = Number(els.draftAmount.value);
    if (!amount || amount <= 0) {
      showError('An entry needs an amount above zero.');
      return;
    }
    Ledger.addEntry(state, {
      amount: amount,
      type: els.draftDirection.value,
      category: els.draftCategory.value,
      note: els.draftNote.value,
      m: Number(els.draftPerson.value) || 0,
      date: els.draftDate.value,
      heard: draft.transcript,
    });
    persist();
    draft = null;
    els.draftCard.hidden = true;
    showError('');
    render();
  }

  /* ---------------- the week, spoken ---------------- */

  function speakWeek() {
    els.summaryBtn.disabled = true;
    els.summaryBtn.textContent = 'Speaking…';
    post('/api/summary', { entries: state.txns, language: els.summaryLang.value })
      .then(function () {
        els.summaryBtn.disabled = false;
        els.summaryBtn.textContent = 'Speak the week';
      })
      .catch(function () {
        els.summaryBtn.disabled = false;
        els.summaryBtn.textContent = 'Speak the week';
      });
  }

  function showSummary(data) {
    els.summaryOut.hidden = false;
    els.summaryText.textContent = data.text;
    var notes = (data.notes || []).map(function (note) {
      return '<p>' + escapeHtml(note) + '</p>';
    });
    if (data.audioError) {
      notes.push(
        '<p>' +
          escapeHtml('The summary voice failed: ' + data.audioError + ' The words above are still correct.') +
          '</p>'
      );
    }
    els.summaryNotes.innerHTML = notes.join('');

    if (data.audio && data.audio.base64) {
      els.summaryAudio.src = 'data:' + data.audio.mimeType + ';base64,' + data.audio.base64;
      els.summaryAudio.hidden = false;
      els.summaryAudio.play().catch(function () {
        /* the person can press play */
      });
    } else {
      els.summaryAudio.removeAttribute('src');
      els.summaryAudio.hidden = true;
    }
  }

  /* ---------------- statement, import, people ---------------- */

  function downloadCsv() {
    var csv = Ledger.statementCsv(state, 0);
    var blob = new Blob([csv], { type: 'text/csv' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'bolkhata-statement-' + Ledger.today() + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 2000);
  }

  function importBackup(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var payload = JSON.parse(String(reader.result));
        var result = Ledger.importBackup(state, payload);
        persist();
        render();
        showError('');
        els.micState.textContent = 'Imported ' + result.added + ' entries from Money Ledger'
          + (result.skippedPeople ? ' (' + result.skippedPeople + ' left out: no matching person)' : '');
      } catch (error) {
        showError(error.message);
      }
    };
    reader.readAsText(file);
  }

  function addPerson(event) {
    event.preventDefault();
    var name = els.personName.value.trim();
    if (!name) return;
    if (state.members.indexOf(name) !== -1) {
      showError('That person is already in the list.');
      return;
    }
    if (state.members.length >= 30) {
      showError('That is the maximum number of people.');
      return;
    }
    state.members.push(name);
    els.personName.value = '';
    persist();
    render();
  }

  /* ---------------- wiring ---------------- */

  els.micBtn.addEventListener('click', function () {
    if (recorder && recorder.state === 'recording') stopRecording();
    else startRecording();
  });

  els.textForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var text = els.textInput.value.trim();
    if (!text) return;
    sendText(text);
    els.textInput.value = '';
  });

  els.draftForm.addEventListener('submit', saveDraft);
  els.discardBtn.addEventListener('click', function () {
    draft = null;
    els.draftCard.hidden = true;
  });
  els.summaryBtn.addEventListener('click', speakWeek);
  els.csvBtn.addEventListener('click', downloadCsv);
  els.importInput.addEventListener('change', function () {
    if (this.files && this.files[0]) importBackup(this.files[0]);
    this.value = '';
  });
  els.personForm.addEventListener('submit', addPerson);

  var params = new URLSearchParams(window.location.search);
  if (params.get('seed') === 'demo' && !state.txns.length) {
    Ledger.seedDemo(state);
    persist();
  }

  // Demo helpers for a screenshot or a video: ?seed=demo fills a week,
  // ?demo=entry opens the review card with a sample sentence. Neither runs
  // unless it is in the URL.
  if (params.get('demo') === 'entry') {
    showDraft({
      transcript: 'auto pe do sau diye',
      languageCode: 'hi-IN',
      provider: 'stub',
      entryProvider: 'stub',
      models: { stt: null, chat: null },
      notes: ['Stub: the sentence was read by the offline rules parser, not the Sarvam chat model.'],
      entry: {
        amount: 200,
        direction: 'spent',
        category: 'transport',
        note: 'auto ride',
        currency: 'INR',
        confidence: 0.85,
      },
    });
  }

  if (params.get('demo') === 'summary') {
    speakWeek();
  }

  health();
  render();
})();
