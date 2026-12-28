'use strict';

/**
 * The week summary: numbers are computed here, in code, so the figure the app
 * speaks is always the figure in the ledger. Bulbul only has to say it.
 *
 * Entries use the ledger model shared with nadeem9986/expense-tracker:
 *   { date: 'YYYY-MM-DD', amount: <rupees>, type: 'spent' | 'in', category, note }
 */

const CATEGORY_LABELS = {
  food: { en: 'food', hi: 'खाने', kn: 'ಊಟ' },
  transport: { en: 'travel', hi: 'सफ़र', kn: 'ಪ್ರಯಾಣ' },
  groceries: { en: 'groceries', hi: 'किराने', kn: 'ದಿನಸಿ' },
  bills: { en: 'bills', hi: 'बिल', kn: 'ಬಿಲ್' },
  health: { en: 'health', hi: 'दवा-इलाज', kn: 'ಆರೋಗ್ಯ' },
  rent: { en: 'rent', hi: 'किराया', kn: 'ಬಾಡಿಗೆ' },
  fun: { en: 'fun', hi: 'मनोरंजन', kn: 'ಮನರಂಜನೆ' },
  shopping: { en: 'shopping', hi: 'खरीदारी', kn: 'ಖರೀದಿ' },
  other: { en: 'other', hi: 'अन्य', kn: 'ಇತರೆ' },
};

// Paise are real money, and this file's whole job is to say the ledger's own figure.
// Rounding to whole rupees made two ₹10.50 entries speak as ₹11 and ₹11 under a ₹21
// total, so amounts are kept to the paise and printed the way the ledger prints them:
// a whole amount stays whole, one with paise shows two decimals.
const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const WHOLE = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const PAISE = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function money(n) {
  const v = round2(n);
  return (v % 1 === 0 ? WHOLE : PAISE).format(v);
}
const rupees = { format: money };

// The week is counted in the user's day, not the server's. A server running in UTC
// would otherwise still call it yesterday until 05:30 IST, and drop everything the
// person logged after midnight.
const TZ_OFFSET_MIN = Number(process.env.TZ_OFFSET_MIN || 330); // Asia/Kolkata

function inUserDay(date) {
  return new Date(date.getTime() + TZ_OFFSET_MIN * 60000);
}

function dayKey(date) {
  const d = inUserDay(date);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function windowStart(daysAgo, now) {
  const d = inUserDay(now);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return dayKey(d);
}

function label(category, lang) {
  const entry = CATEGORY_LABELS[category] || CATEGORY_LABELS.other;
  return entry[lang] || entry.en;
}

function inWindow(entries, from, to) {
  // A damaged book can carry an entry that is not an object, or an amount that is not
  // a number. The summary has to still answer, so those rows are skipped here instead
  // of throwing a 500 at the person asking what they spent.
  return entries.filter((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    if (entry.type === 'in') return false;
    if (!Number.isFinite(Number(entry.amount)) || Number(entry.amount) <= 0) return false;
    return entry.date >= from && entry.date <= to;
  });
}

/**
 * @param {Array} entries
 * @param {Date} [now]
 */
function statsFor(entries, now = new Date()) {
  const thisWeekFrom = windowStart(6, now);
  const lastWeekFrom = windowStart(13, now);
  const lastWeekTo = windowStart(7, now);
  const today = dayKey(now);

  const week = inWindow(entries, thisWeekFrom, today);
  const previous = inWindow(entries, lastWeekFrom, lastWeekTo);

  const byCategory = {};
  for (const entry of week) {
    const category = entry.category || 'other';
    byCategory[category] = (byCategory[category] || 0) + Number(entry.amount || 0);
  }

  const topCategory = Object.entries(byCategory).sort((a, b) => b[1] - a[1])[0] || null;
  const biggest = week
    .slice()
    .sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0))[0] || null;

  const total = week.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  const prevTotal = previous.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);

  return {
    from: thisWeekFrom,
    to: today,
    total: round2(total),
    count: week.length,
    byCategory,
    topCategory: topCategory ? { category: topCategory[0], total: round2(topCategory[1]) } : null,
    biggest: biggest
      ? {
          amount: round2(biggest.amount),
          note: biggest.note || '',
          category: biggest.category || 'other',
        }
      : null,
    prevTotal: round2(prevTotal),
    delta: round2(total - prevTotal),
  };
}

function changeSentence(stats, lang) {
  if (!stats.prevTotal) {
    if (lang === 'hi') return 'पिछले हफ़्ते कुछ दर्ज नहीं था, इसलिए तुलना नहीं है।';
    if (lang === 'kn') return 'ಕಳೆದ ವಾರ ಏನೂ ದಾಖಲಾಗಿರಲಿಲ್ಲ, ಹೋಲಿಕೆ ಇಲ್ಲ.';
    return 'Nothing was logged last week, so there is nothing to compare.';
  }
  const diff = rupees.format(Math.abs(stats.delta));
  if (stats.delta === 0) {
    if (lang === 'hi') return 'पिछले हफ़्ते के बराबर।';
    if (lang === 'kn') return 'ಕಳೆದ ವಾರದಷ್ಟೇ.';
    return 'That is the same as last week.';
  }
  const up = stats.delta > 0;
  if (lang === 'hi') return `पिछले हफ़्ते से ₹${diff} ${up ? 'ज़्यादा' : 'कम'}।`;
  if (lang === 'kn') return `ಕಳೆದ ವಾರಕ್ಕಿಂತ ₹${diff} ${up ? 'ಜಾಸ್ತಿ' : 'ಕಡಿಮೆ'}.`;
  return `That is ₹${diff} ${up ? 'more' : 'less'} than last week.`;
}

function emptySentence(lang) {
  if (lang === 'hi') return 'इस हफ़्ते कोई खर्च दर्ज नहीं है।';
  if (lang === 'kn') return 'ಈ ವಾರ ಯಾವುದೇ ಖರ್ಚು ದಾಖಲಾಗಿಲ್ಲ.';
  return 'No spending logged this week.';
}

function buildText(stats, lang) {
  if (!stats.count) return emptySentence(lang);
  const total = rupees.format(stats.total);
  const biggest = stats.biggest;
  const top = stats.topCategory;

  if (lang === 'hi') {
    const parts = [
      `इस हफ़्ते आपने ${stats.count} ${stats.count === 1 ? 'खर्चे' : 'खर्चों'} में ₹${total} खर्च किए।`,
    ];
    if (biggest) {
      parts.push(`सबसे बड़ा खर्च ₹${rupees.format(biggest.amount)} था, ${label(biggest.category, 'hi')} पर।`);
    }
    if (top) {
      parts.push(`सबसे ज़्यादा पैसा ${label(top.category, 'hi')} में गया, ₹${rupees.format(top.total)}।`);
    }
    parts.push(changeSentence(stats, 'hi'));
    return parts.join(' ');
  }

  if (lang === 'kn') {
    const parts = [
      `ಈ ವಾರ ನೀವು ${stats.count} ${stats.count === 1 ? 'ಖರ್ಚಿನಲ್ಲಿ' : 'ಖರ್ಚುಗಳಲ್ಲಿ'} ₹${total} ಖರ್ಚು ಮಾಡಿದ್ದೀರಿ.`,
    ];
    if (biggest) {
      parts.push(`ಅತಿ ದೊಡ್ಡ ಖರ್ಚು ₹${rupees.format(biggest.amount)}, ಅದು ${label(biggest.category, 'kn')} ಮೇಲೆ.`);
    }
    if (top) {
      parts.push(`ಹೆಚ್ಚು ಹಣ ${label(top.category, 'kn')} ಗೆ ಹೋಗಿದೆ, ₹${rupees.format(top.total)}.`);
    }
    parts.push(changeSentence(stats, 'kn'));
    return parts.join(' ');
  }

  const parts = [`This week you spent ₹${total} across ${stats.count} ${stats.count === 1 ? 'entry' : 'entries'}.`];
  if (biggest) {
    const what = biggest.note ? `${biggest.note} (${label(biggest.category, 'en')})` : label(biggest.category, 'en');
    parts.push(`The biggest was ₹${rupees.format(biggest.amount)} on ${what}.`);
  }
  if (top) {
    parts.push(`${label(top.category, 'en').replace(/^./, (c) => c.toUpperCase())} took the most: ₹${rupees.format(top.total)}.`);
  }
  parts.push(changeSentence(stats, 'en'));
  return parts.join(' ');
}

function summarize(entries, lang = 'en') {
  const stats = statsFor(entries);
  return { text: buildText(stats, lang), stats };
}

module.exports = { summarize, statsFor, buildText, CATEGORY_LABELS, dayKey };
