/* ------------------------------------------------------------------
 * Expense Diary - bank alert parser
 * Reads an Indian bank SMS or alert e-mail and returns a transaction,
 * or null when the text is not a completed debit/credit (OTP, dues,
 * promotions, collect requests and the like).
 * The same code runs in the iPhone app and in Google Apps Script.
 * ------------------------------------------------------------------ */
var ExpenseParser = (function () {
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

  var BANKS = [
    [/\bHDFC\b/i, 'HDFC Bank'], [/\bFederal\s*Bank\b|\bFEDBNK\b|-\s*Federal\b/i, 'Federal Bank'],
    [/\bSBI\b|\bState Bank\b/i, 'SBI'], [/\bICICI\b/i, 'ICICI Bank'], [/\bAxis\b/i, 'Axis Bank'],
    [/\bKotak\b/i, 'Kotak Bank'], [/\bCanara\b/i, 'Canara Bank'], [/\bIDFC\b/i, 'IDFC First Bank'],
    [/\bYes\s*Bank\b/i, 'Yes Bank'], [/\bIndusInd\b/i, 'IndusInd Bank'], [/\bBank of Baroda\b|\bBOB\b/i, 'Bank of Baroda'],
    [/\bPNB\b|\bPunjab National\b/i, 'PNB'], [/\bUnion Bank\b/i, 'Union Bank'], [/\bSouth Indian Bank\b|\bSIB\b/i, 'South Indian Bank'],
    [/\bESAF\b/i, 'ESAF Bank'], [/\bCSB\b/i, 'CSB Bank'], [/\bDhanlaxmi\b/i, 'Dhanlaxmi Bank'], [/\bIndian Bank\b/i, 'Indian Bank'],
    [/BOBCARD/i, 'BOBCARD'], [/\bScapia\b/i, 'Scapia'], [/\bOneCard\b/i, 'OneCard'], [/\bAmex\b|American Express/i, 'American Express'], [/\bRBL\b/i, 'RBL Bank'], [/\bFederal\b|\bFEDBNK\b/i, 'Federal Bank'], [/\bJupiter\b/i, 'Jupiter'], [/\bFi\b(?= Money| -)/, 'Fi'], [/\bBank of India\b/i, 'Bank of India'], [/\bAU Small\b/i, 'AU Bank'], [/\bPaytm Payments\b/i, 'Paytm Bank']
  ];

  var NOT_A_TRANSACTION = /\bOTP\b|one[\s-]time\s+password|verification code|\bis due\b|\bdue on\b|\bdue date\b|will be debited|to be debited|requested (?:money|rs|inr)|collect request|has requested|\bpre-?approved\b|\bapply now\b|\boffer\b.*\bT&C\b|\bdeclined\b|\bfailed\b|\bunsuccessful\b|\bnot been\b/i;
  var CREDIT_WORDS = /\b(credited|credit alert|credit of|received|deposited|refunded|refund of|reversed|reversal|cashback|added to your)\b/ig;
  var DEBIT_WORDS = /\b(debited|debit alert|debit of|sent|spent|paid|withdrawn|withdrawal|purchase|charged|transferred to|txn of|transaction of|used at|used for|autopay|auto-debit|auto debit|deducted)\b/ig;
  var AMOUNT = /(?:^|[^a-z])(?:rs\.?|inr|₹)\s*:?\s*([\d,]+(?:\.\d+)?)/ig;
  var BALANCE = /(?:avl\.?\s*|available\s*|clr\.?\s*)?bal(?:ance)?\.?\s*(?:is|:|-|=)?\s*(?:rs\.?|inr|₹)\s*:?\s*([\d,]+(?:\.\d+)?)/i;

  var CATEGORY_RULES = {
    expense: [
      [/\bchit|chitty|\bkuri\b|\bksfe\b/i, 'Chitty'],
      [/credit card (?:bill|payment)|\bcc bill\b|card bill payment|\bcred\b|cred club/i, 'Credit Card Bill'],
      [/swiggy|zomato|restaurant|hotel|cafe|café|bakery|biryani|kitchen|food|tea\b|juice/i, 'Food & Dining'],
      [/supermarket|hypermarket|mart\b|bigbasket|blinkit|zepto|grocer|stores?\b|provision|vegetable|fish|meat|chicken|milma|dmart|reliance fresh/i, 'Groceries'],
      [/petrol|fuel|diesel|hpcl|bpcl|iocl|indian oil|bharat petroleum|hp pay|filling station/i, 'Fuel'],
      [/uber|ola\b|rapido|irctc|ksrtc|metro|railway|redbus|makemytrip|airline|indigo|fastag|parking|\btoll\b(?![\s-]*free)/i, 'Travel'],
      [/amazon|flipkart|myntra|ajio|meesho|nykaa|croma|lulu|decathlon|silks?\b|sarees?|textiles|tailor|footwear/i, 'Shopping'],
      [/electricity|kseb|water authority|airtel|jio|vodafone|\bvi\b|bsnl|recharge|broadband|dth|tata play|gas\b|lpg|bill\s*pay|billdesk/i, 'Bills & Utilities'],
      [/pharma|medical|hospital|clinic|apollo|lab\b|diagnostic|medplus|chemist|doctor/i, 'Health'],
      [/netflix|hotstar|prime video|spotify|bookmyshow|youtube|cinema|pvr|inox/i, 'Entertainment'],
      [/\brent\b/i, 'Rent'], [/\bemi\b|loan|nach|\becs\b/i, 'EMI & Loans'],
      [/insurance|lic\b|premium/i, 'Insurance'], [/school|college|tuition|fees|course|udemy|byju/i, 'Education'],
      [/zerodha|groww|upstox|dhan\b|angel one|mutual fund|\bsip\b|smallcase|kuvera|nps\b|ppf/i, 'Investments'],
      [/\batm\b|cash withdrawal/i, 'Cash Withdrawal']
    ],
    income: [
      [/salary|\bsal\b|payroll/i, 'Salary'], [/\bchit|chitty|\bkuri\b|\bksfe\b/i, 'Chitty'], [/interest|\bint\.?\s*pd\b/i, 'Interest'],
      [/refund|reversal|reversed|cashback/i, 'Refund & Cashback'], [/dividend/i, 'Dividend'],
      [/zerodha|groww|upstox|dhan\b|angel one|angel broking|redemption|mutual fund/i, 'Investments']
    ]
  };

  function num(s) { return parseFloat(String(s).replace(/,/g, '')); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }
  function validDate(y, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }
  function fullYear(y) { y = parseInt(y, 10); return y < 100 ? 2000 + y : y; }

  function firstIndex(re, text) {
    re.lastIndex = 0; var m = re.exec(text); re.lastIndex = 0;
    return m ? m.index : -1;
  }

  function findDate(text, now) {
    var candidates = [];
    var m, re = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/g;
    while ((m = re.exec(text))) {
      var d = +m[1], mo = +m[2], y = fullYear(m[3]);
      if (validDate(y, mo, d)) candidates.push({ i: m.index, v: iso(y, mo, d) });
    }
    re = /\b(\d{1,2})[\s\-]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-,]*(\d{2,4})(?!\d)/ig;
    while ((m = re.exec(text))) {
      var d2 = +m[1], mo2 = MONTHS[m[2].toLowerCase()], y2 = fullYear(m[3]);
      if (validDate(y2, mo2, d2)) candidates.push({ i: m.index, v: iso(y2, mo2, d2) });
    }
    re = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
    while ((m = re.exec(text))) {
      if (validDate(+m[1], +m[2], +m[3])) candidates.push({ i: m.index, v: iso(+m[1], +m[2], +m[3]) });
    }
    candidates.sort(function (a, b) { return a.i - b.i; });
    var limit = new Date(now.getTime() + 2 * 86400000);
    for (var k = 0; k < candidates.length; k++) {
      var p = candidates[k].v.split('-');
      if (new Date(+p[0], +p[1] - 1, +p[2]) <= limit) return candidates[k].v;
    }
    return null;
  }

  function findTime(text) {
    var m = /\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\s*(am|pm)?\b/i.exec(text);
    if (!m) return '';
    var h = +m[1];
    if (m[3]) { var pm = /pm/i.test(m[3]); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
    return pad(h) + ':' + m[2];
  }

  var STOP = '(?=\\s+on\\s|\\s+On\\b|\\s+ON\\b|\\n|\\.\\s*Ref|\\s+Ref\\w*|\\s+If\\b|\\s+Avl\\b|\\s*\\(|\\.\\s+[A-Z]|\\.\\s*$|\\s+via\\b|\\s+using\\b|\\s+at\\s+\\d|\\s+for\\s|\\s+was\\b|\\s+(?:deducted|debited|charged|credited)\\b|\\s+is\\s+successful|\\s+has\\b|\\.\\s*Not you|\\.\\s*Call|\\s+Call\\s+\\d|,|;|\\s*$)';
  function cleanParty(s) {
    if (!s) return '';
    s = s.replace(/\s+/g, ' ').replace(/^[\s:.\-]+|[\s:.\-]+$/g, '');
    s = s.replace(/^(?:NEFT|IMPS|UPI|RTGS|NACH)\s*[-:\s]\s*(?:from|to|by)?\s*/i, '');
    if (s.indexOf('/') >= 0) {
      // bank narrations such as "N/AXNFCN1522144467/UTIB0000004/ANGEL ONE LTD DSCNB"
      var segs = s.split('/').map(function (x) { return x.trim(); }).filter(function (x) {
        return /[a-z]{3}/i.test(x) && !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(x) && (x.match(/\d/g) || []).length < x.length / 3;
      });
      if (segs.length) s = segs.sort(function (a, b) { return (b.match(/\s/g) || []).length - (a.match(/\s/g) || []).length; })[0];
    }
    if (/^(?:your\b|a\/c|ac\b|acct|account|card\b|\d+$|beneficiary$|ATM\b|POS\b|NEFT$|IMPS$|UPI$|RTGS$)/i.test(s)) return '';
    if (/\ba\/c\b|\baccount\b/i.test(s)) return '';
    if (/^(?:inform|check|report|view|use|be|the|you|your|us|know|call|help|date|ensure|avoid|this|our|a|an|reach|contact|block|whatsapp|mycards|greetings)\b/i.test(s)) return '';
    if (/\b(?:has been|have been|is debited|is credited|were|kindly)\b/i.test(s)) return '';
    if (/^\d{1,2}:\d{2}/.test(s)) return '';
    return s.length > 60 ? s.slice(0, 60) : s;
  }
  function findParty(text, type) {
    // "VPA abc@okhdfcbank (NAME)" - prefer the name shown in brackets
    var named = /\bVPA\s*:?\s*[\w.*\-]+@[\w.\-]+\s*\(([^)]{2,60})\)/i.exec(text);
    if (named) { var nm = cleanParty(named[1]); if (nm) return nm; }
    var tries = type === 'expense'
      ? [new RegExp('\\b(?:Payee|Beneficiary|Merchant)\\s*(?:name)?\\s*:\\s*(.+?)' + STOP, 'i'),
         new RegExp('\\b(?:towards|to|at|for)\\b\\s*:?\\s*(?:VPA\\s*:?\\s*)?(.+?)' + STOP, 'i'), new RegExp('\\bInfo\\s*:?\\s*(.+?)' + STOP, 'i')]
      : [new RegExp('\\b(?:Sender|Remitter|Received from)\\s*(?:name)?\\s*:\\s*(.+?)' + STOP, 'i'),
         new RegExp('\\b(?:from|by|towards)\\b\\s*:?\\s*(?:VPA\\s*:?\\s*)?(.+?)' + STOP, 'i'), new RegExp('\\bInfo\\s*:?\\s*(.+?)' + STOP, 'i')];
    // Card spends: "... on 28-Oct-26 on AMAZON PAY IN."
    if (type === 'expense') tries.push(/\bon\s+(?!\d)([A-Z][A-Z0-9 &*'._\-]{2,}?)(?=\.\s|\.$|\s+Avl|\s*$)/);
    for (var i = 0; i < tries.length; i++) {
      var re = tries[i], src = text, guard = 0;
      while (guard++ < 15) {
        var m = re.exec(src);
        if (!m) break;
        var c = cleanParty(m[1]);
        if (c && !/^(?:rs\.?|inr|₹)?\s*[\d,.]+$/i.test(c)) return c;
        src = src.slice(m.index + 2);
      }
    }
    return '';
  }

  function findAccount(text) {
    var m = /\b(?:a\/c|acct|account|ac)\b\.?\s*(?:no\.?|number)?\s*[:\-]?\s*(?:ending\s*(?:with|in)?\s*)?[*xX#.\s]*(\d{3,6})\b/i.exec(text);
    if (m) return m[1];
    m = /\bcard\b\s*(?:no\.?)?\s*(?:ending\s*(?:with|in)?\s*)?[*xX#.\s]*(\d{4})\b/i.exec(text);
    return m ? m[1] : '';
  }

  function findBank(text) {
    var best = null;
    for (var i = 0; i < BANKS.length; i++) {
      var m = BANKS[i][0].exec(text);
      if (m && (!best || m.index < best.i)) best = { i: m.index, v: BANKS[i][1] };
    }
    return best ? best.v : '';
  }

  function findMode(text) {
    var m = /\b(UPI|NEFT|IMPS|RTGS|ATM|POS|NACH|ECS|cheque|debit card|credit card|card)\b/i.exec(text);
    if (!m) return '';
    var v = m[1].toLowerCase();
    if (v === 'cheque') return 'Cheque';
    if (v.indexOf('card') >= 0) return 'Card';
    return m[1].toUpperCase();
  }

  function findRef(text) {
    var m = /\b(?:ref(?:erence)?(?:\s*(?:no|number))?\.?(?:\s*is)?|utr(?:\s*no)?|upi(?:\s*ref)?(?:\s*no)?|txn\s*(?:id|no)?|rrn)\s*[.:#\-]?\s*(\d{6,})/i.exec(text);
    return m ? m[1] : '';
  }

  function guessCategory(type, hay) {
    var rules = CATEGORY_RULES[type] || [];
    for (var i = 0; i < rules.length; i++) if (rules[i][0].test(hay)) return rules[i][1];
    return 'Others';
  }

  function parse(raw, now) {
    if (!raw) return null;
    now = now || new Date();
    var text = String(raw).replace(/\r/g, '')
      .replace(/<\s*https?:\/\/[^>]*>/gi, ' ').replace(/https?:\/\/\S+/gi, ' ')
      .replace(/\*/g, ' ').replace(/[ \t\u00a0]+/g, ' ').trim();
    // Safety footers ("Never share your OTP/PIN") must not hide a real transaction
    var screened = text.replace(/(?:never|do not|don'?t|pls don'?t|please do not)\s+(?:ever\s+)?share[^.\n]*/gi, ' ');
    if (NOT_A_TRANSACTION.test(screened)) return null;

    var ci = firstIndex(CREDIT_WORDS, text), di = firstIndex(DEBIT_WORDS, text);
    var type = null;
    if (ci >= 0 && (di < 0 || ci < di)) type = 'income';
    else if (di >= 0) type = 'expense';
    if (!type) return null;

    var bal = BALANCE.exec(text), balance = bal ? num(bal[1]) : null;
    var balStart = bal ? bal.index : -1, balEnd = bal ? bal.index + bal[0].length : -1;
    var amount = null, m;
    AMOUNT.lastIndex = 0;
    while ((m = AMOUNT.exec(text))) {
      if (bal && m.index >= balStart - 1 && m.index < balEnd) continue;
      var v = num(m[1]);
      if (v > 0) { amount = v; break; }
    }
    AMOUNT.lastIndex = 0;
    if (amount === null) {
      // e.g. SBI: "A/C X1234 debited by 250.0 on date ..."
      var f = /\b(?:debited|credited|spent|paid|sent)\s*(?:by|with|for|of)?\s*:?\s*([\d,]*\d\.\d{1,2}|[\d,]*\d)(?![\d\/\-])/i.exec(text);
      if (f && num(f[1]) > 0) amount = num(f[1]);
    }
    if (amount === null) return null;

    var date = findDate(text, now), dateFound = !!date;
    if (!date) date = iso(now.getFullYear(), now.getMonth() + 1, now.getDate());
    var party = findParty(text, type), mode = findMode(text);
    var description = mode === 'ATM' && type === 'expense' ? 'ATM withdrawal' : party ? (mode ? mode + (type === 'income' ? ' from ' : mode === 'Card' ? ' at ' : ' to ') : '') + party : (type === 'expense' ? 'Debit' : 'Credit') + (mode ? ' via ' + mode : '');

    return {
      type: type,
      amount: Math.round(amount * 100) / 100,
      date: date,
      time: findTime(text),
      party: party,
      description: description,
      account: findAccount(text),
      bank: findBank(text),
      mode: mode,
      ref: findRef(text),
      balance: balance,
      category: party && guessCategory(type, party) !== 'Others' ? guessCategory(type, party) : guessCategory(type, text),
      confidence: dateFound && party ? 'high' : 'low'
    };
  }

  return { parse: parse, guessCategory: guessCategory, categories: CATEGORY_RULES };
})();

/* ------------------------------------------------------------------
 * Expense Diary (version 2) - Google Apps Script back end
 *
 * Sheets kept in this spreadsheet:
 *   Inbox    - bank SMS / e-mails that were read, waiting for you to confirm
 *   Entries  - your confirmed income and expense diary
 *   Holdings - assets and liabilities (insurance, chitty, loans, deposits...)
 *
 * First-time setup (or after pasting a new version): choose the function
 * "setup" in the toolbar and press Run. The Execution log shows your key.
 * ------------------------------------------------------------------ */

/* The Google Sheet that holds your data. Leave empty when this script is
   opened from the Sheet itself (Extensions > Apps Script). */
var SPREADSHEET_ID = '';

function ss_() {
  var props = PropertiesService.getScriptProperties();
  if (SPREADSHEET_ID) {
    // Remember it, so pasting a newer version of this code (where the line above is blank) keeps using the same Sheet.
    if (props.getProperty('SHEET_ID') !== SPREADSHEET_ID) props.setProperty('SHEET_ID', SPREADSHEET_ID);
    return SpreadsheetApp.openById(SPREADSHEET_ID);
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  // A copied standalone service keeps its own Sheet, created on first setup.
  var id = props.getProperty('SHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  // Never start an empty Sheet for a service that is already in use.
  if (props.getProperty('TOKEN')) throw new Error('Your Google Sheet was not found. In Apps Script, open Project Settings, Script properties, and set SHEET_ID to your Sheet\'s ID.');
  var created = SpreadsheetApp.create('Expense Diary');
  props.setProperty('SHEET_ID', created.getId());
  return created;
}

var KINDS = {
  entry: { sheet: 'Entries', headers: ['id', 'date', 'time', 'type', 'amount', 'category', 'description', 'party', 'account', 'bank',
    'mode', 'ref', 'balance', 'source', 'status', 'note', 'raw', 'created', 'updated'] },
  inbox: { sheet: 'Inbox', headers: ['id', 'date', 'time', 'type', 'amount', 'category', 'description', 'party', 'account', 'bank',
    'mode', 'ref', 'balance', 'source', 'status', 'msgId', 'entryId', 'raw', 'received', 'updated'] },
  account: { sheet: 'Accounts', headers: ['id', 'group', 'name', 'institution', 'accType', 'holder', 'number', 'ifsc', 'branch', 'customerId',
    'dpId', 'clientId', 'nominee', 'mobile', 'email', 'balance', 'inNetWorth', 'status', 'notes', 'created', 'updated'] },
  note: { sheet: 'Notes', headers: ['id', 'date', 'time', 'title', 'details', 'label', 'amount', 'remind', 'created', 'updated', 'alert'] },
  holding: { sheet: 'Holdings', headers: ['id', 'side', 'type', 'name', 'party', 'ref', 'amount', 'current', 'rate', 'installment',
    'frequency', 'start', 'end', 'nextDue', 'status', 'notes', 'created', 'updated', 'alert'] }
};
var NUMERIC = { amount: 1, balance: 1, current: 1, rate: 1, installment: 1 };
var DATE_KEYS = { date: 1, start: 1, end: 1, nextDue: 1, remind: 1 };
var NOTE_FIELDS = ['date', 'time', 'title', 'details', 'label', 'amount', 'remind', 'alert'];
var ACCOUNT_FIELDS = ['group', 'name', 'institution', 'accType', 'holder', 'number', 'ifsc', 'branch', 'customerId', 'dpId', 'clientId',
  'nominee', 'mobile', 'email', 'balance', 'inNetWorth', 'status', 'notes'];
var ENTRY_FIELDS = ['date', 'time', 'type', 'amount', 'category', 'description', 'party', 'account', 'bank', 'mode', 'ref', 'balance', 'source', 'raw', 'note'];
var HOLDING_FIELDS = ['side', 'type', 'name', 'party', 'ref', 'amount', 'current', 'rate', 'installment', 'frequency', 'start', 'end', 'nextDue', 'status', 'notes', 'alert'];
var PROCESSED_LABEL = 'ExpenseDiary-Processed';
var DEFAULT_GMAIL_QUERY = '(from:hdfcbank.net OR from:hdfcbank.bank.in OR from:federalbank.co.in OR from:federal.bank.in) (debited OR credited OR spent) newer_than:7d';
var SCAN_GAP_MS = 60 * 1000;
var REMIND_DAYS = 7;      // e-mail reminders start this many days before a due date
var REMIND_HOUR = 8;      // and are sent once a day, after this hour
var APP_URL = 'https://aj9236.github.io/Expense-Diary/';

/* ---------- setup ---------- */
function setup() {
  var props = PropertiesService.getScriptProperties();
  Object.keys(KINDS).forEach(getSheet_);
  if (!props.getProperty('TOKEN')) props.setProperty('TOKEN', newKey_());
  if (!props.getProperty('GMAIL_QUERY')) props.setProperty('GMAIL_QUERY', DEFAULT_GMAIL_QUERY);
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var h = t.getHandlerFunction();
    if (h === 'scanGmail' || h === 'scheduledScan') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('scheduledScan').timeBased().everyMinutes(10).create();
  if (!GmailApp.getUserLabelByName(PROCESSED_LABEL)) GmailApp.createLabel(PROCESSED_LABEL);
  migrate_();
  Logger.log('Setup complete. Sheets ready: Inbox, Entries, Holdings.');
  Logger.log('YOUR ACCESS KEY (keep it private): ' + props.getProperty('TOKEN'));
  Logger.log('Gmail search used: ' + props.getProperty('GMAIL_QUERY'));
  Logger.log('Your Sheet: ' + ss_().getUrl());
  Logger.log('Next: Deploy > New deployment > Web app, Who has access: Anyone. Then open the Web app URL with ?connect at the end.');
}

function resetAccessKey() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty('TOKEN', newKey_());
  props.deleteProperty('CONNECT_SHOWN');
  Logger.log('NEW ACCESS KEY: ' + props.getProperty('TOKEN'));
}

function newKey_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 24); }

/* Runs every 10 minutes so e-mails are already waiting when you open the app. */
function scheduledScan() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    try { scanGmail_(); } catch (e) { Logger.log('Scan failed: ' + e); }
    try { dailyReminders_(false); } catch (e) { Logger.log('Reminder failed: ' + e); }
  } finally { lock.releaseLock(); }
}

/* ---------- due-date reminders ----------
   Once a day, an e-mail to you lists every open item whose due date is within the next week.
   An item stops appearing when it is closed, when its date has passed, or when its reminder is switched off. */
function todayInfo_() {
  var tz = Session.getScriptTimeZone() || 'Asia/Kolkata', now = new Date();
  return { day: Utilities.formatDate(now, tz, 'yyyy-MM-dd'), hour: Number(Utilities.formatDate(now, tz, 'H')) };
}
function daysBetween_(fromIso, toIso) {
  var a = String(fromIso).split('-'), b = String(toIso).split('-');
  return Math.round((Date.UTC(+b[0], +b[1] - 1, +b[2]) - Date.UTC(+a[0], +a[1] - 1, +a[2])) / 86400000);
}
function dueReminders_(day) {
  var out = [];
  function add(kind, item, label, when, amount) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(when || ''))) return;
    var d = daysBetween_(day, when);
    if (d < 0 || d > REMIND_DAYS) return;
    out.push({ kind: kind, id: item.id, name: item.name || item.title || 'Item', type: item.type || item.label || '', party: item.party || '',
      ref: item.ref || '', label: label, date: String(when), days: d, amount: amount });
  }
  readAll_('holding').forEach(function (h) {
    if (h.status === 'closed' || h.alert === 'off') return;
    add('holding', h, 'Due', h.nextDue, toNum_(h.installment));
    var card = /card$/i.test(String(h.type || ''));
    if (h.end && h.end !== h.nextDue) add('holding', h, card ? 'Expires' : h.side === 'liability' ? 'Ends' : 'Matures', h.end, card ? null : toNum_(h.current) || toNum_(h.amount));
  });
  readAll_('note').forEach(function (n) {
    if (n.alert === 'off') return;
    add('note', n, 'Reminder', n.remind, toNum_(n.amount));
  });
  return out.sort(function (a, b) { return a.days - b.days || String(a.name).localeCompare(b.name); });
}
function rupees_(n) {
  if (!n) return '';
  var s = String(Math.round(n)), last = s.slice(-3), rest = s.slice(0, -3);
  return '\u20b9' + (rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last : last);
}
function dmy_(iso) { var p = String(iso).split('-'); return p[2] + '-' + p[1] + '-' + p[0]; }
function dailyReminders_(force) {
  var props = PropertiesService.getScriptProperties(), t = todayInfo_();
  if (!force && (props.getProperty('REMIND_DAY') === t.day || t.hour < REMIND_HOUR)) return null;
  props.setProperty('REMIND_DAY', t.day);
  var list = dueReminders_(t.day);
  if (!list.length) return { sent: false, count: 0 };
  var when = function (d) { return d === 0 ? 'TODAY' : d === 1 ? 'tomorrow' : 'in ' + d + ' days'; };
  var esc = function (v) { return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
  var lines = list.map(function (r) {
    return '- ' + r.name + (r.party ? ' (' + r.party + (r.ref ? ' ' + r.ref : '') + ')' : '') + ': ' + r.label.toLowerCase() + ' ' + dmy_(r.date) +
      ' - ' + when(r.days) + (r.amount ? ' - ' + rupees_(r.amount) : '');
  });
  var rows = list.map(function (r) {
    return '<tr><td style="padding:8px 10px;border-bottom:1px solid #e6dccb"><b>' + esc(r.name) + '</b><br><span style="color:#6d6558">' +
      esc([r.type, r.party, r.ref].filter(Boolean).join(' \u00b7 ')) + '</span></td>' +
      '<td style="padding:8px 10px;border-bottom:1px solid #e6dccb;white-space:nowrap">' + r.label + ' ' + dmy_(r.date) + '<br><b style="color:' + (r.days <= 1 ? '#a3341f' : '#2a2620') + '">' + when(r.days) + '</b></td>' +
      '<td style="padding:8px 10px;border-bottom:1px solid #e6dccb;text-align:right;white-space:nowrap">' + (r.amount ? rupees_(r.amount) : '') + '</td></tr>';
  }).join('');
  var subject = 'Reminder: ' + list[0].name + ' ' + list[0].label.toLowerCase() + ' ' + when(list[0].days) + (list.length > 1 ? ' + ' + (list.length - 1) + ' more' : '');
  var html = '<div style="font-family:-apple-system,Roboto,Segoe UI,sans-serif;color:#2a2620;max-width:600px">' +
    '<h2 style="font-family:Georgia,serif;font-weight:normal">Coming up in the next ' + REMIND_DAYS + ' days</h2>' +
    '<table style="border-collapse:collapse;width:100%;font-size:14px">' + rows + '</table>' +
    '<p style="font-size:13px;color:#6d6558">You will get this reminder every day until the date passes. To stop it for one item, open the item in <a href="' + APP_URL + '">Expense Diary</a> and untick "Remind me", or mark it closed.</p></div>';
  GmailApp.sendEmail(Session.getEffectiveUser().getEmail(), subject,
    'Coming up in the next ' + REMIND_DAYS + ' days:\n\n' + lines.join('\n') + '\n\nTo stop a reminder, open the item in Expense Diary (' + APP_URL + ') and untick "Remind me", or mark it closed.',
    { htmlBody: html, name: 'Expense Diary' });
  return { sent: true, count: list.length };
}
/* Run this from the editor to receive today's reminder e-mail straight away. */
function sendRemindersNow() { Logger.log(JSON.stringify(dailyReminders_(true))); }

/* ---------- web endpoints ---------- */
function doGet(e) {
  if (e && e.parameter && e.parameter.connect !== undefined) return connectPage_();
  return json_({ ok: true, app: 'Expense Diary', version: 2, message: 'The service is running.' });
}

/* One-time page that hands this service's address and key to the app.
   It is shown only once; run resetAccessKey to show it again with a new key. */
function connectPage_() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('TOKEN');
  var body;
  if (!token) {
    body = '<h1>Almost there</h1><p>Please go back to Apps Script, choose <b>setup</b> and press <b>Run</b> first.</p>';
  } else if (props.getProperty('CONNECT_SHOWN')) {
    body = '<h1>Already connected</h1><p>For your safety this link is shown only once. To connect again, run <b>resetAccessKey</b> in Apps Script, then open this page again.</p>';
  } else {
    props.setProperty('CONNECT_SHOWN', String(Date.now()));
    var url = ScriptApp.getService().getUrl().replace(/\/dev$/, '/exec');
    var cfg = JSON.stringify({ url: url, token: token });
    var appLink = 'expensediary://setup?cfg=' + encodeURIComponent(cfg);
    var webLink = 'https://aj9236.github.io/Expense-Diary/#setup=' + encodeURIComponent(cfg);
    body = '<h1>Your Expense Diary is ready</h1>' +
      '<p>Tap the button to connect the app on this phone.</p>' +
      '<p><a class="btn" href="' + appLink + '" target="_top">Connect the Android app</a></p>' +
      '<p class="small">On an iPhone or a computer, use this link instead:</p>' +
      '<p><a href="' + webLink + '" target="_top">Open Expense Diary in the browser</a></p>' +
      '<p class="small">If the button does nothing, copy this setup link and paste it in the app under Settings, Web app URL:</p>' +
      '<textarea readonly onclick="this.select()">' + webLink + '</textarea>' +
      '<p class="small">Keep this link private; it works like a password for your records.</p>';
  }
  var html = '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<style>body{font-family:-apple-system,Roboto,sans-serif;background:#f5efe3;color:#2a2620;padding:24px;line-height:1.5}' +
    'h1{font-family:Georgia,serif;font-size:24px}.btn{display:inline-block;background:#8c3b2b;color:#fffaf0;padding:14px 22px;border-radius:12px;text-decoration:none;font-weight:600}' +
    '.small{font-size:14px;color:#6d6558}textarea{width:100%;height:110px;font-size:12px;border-radius:10px;border:1px solid #e6dccb;padding:8px}</style>' +
    '</head><body>' + body + '</body></html>';
  return HtmlService.createHtmlOutput(html).setTitle('Expense Diary').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function doPost(e) {
  var body = {}, raw = (e && e.postData && e.postData.contents) || '';
  try { body = JSON.parse(raw || '{}'); } catch (err) {
    // iPhone Shortcuts may send a form or plain text instead of JSON
    body = {};
    var mp = /name="?text"?[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n([\s\S]*?)\r?\n--/.exec(raw);
    if (mp) body.text = mp[1];
    else if (raw && !/^[\w%+.\-]+=[^\s]*(&|$)/.test(raw)) body.text = raw;
  }
  if (!body || typeof body !== 'object') body = {};
  if (e && e.parameter) Object.keys(e.parameter).forEach(function (k) { if (body[k] === undefined) body[k] = e.parameter[k]; });

  var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!token || String(body.token || '') !== token) return json_({ ok: false, error: 'Access key is missing or incorrect.' });

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    var out = handle_(body);
    out.ok = true;
    return json_(out);
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) { }
  }
}

function handle_(b) {
  migrate_();
  switch (b.action) {
    case 'ping': return { version: 2 };
    case 'ingest': // used by the iPhone Shortcut; small reply unless the app asks for data
      var r = ingest_(b.text, b.source || 'sms', b.at ? new Date(Number(b.at)) : null, null);
      return b.snapshot ? withSnapshot_(r) : r;
    case 'refresh':
      var info = {};
      if (b.scan) {
        try { info.scanned = maybeScan_(!!b.force); } catch (err) { info.scanError = String(err && err.message || err); }
      }
      return withSnapshot_(info);
    case 'confirm': return withSnapshot_({ added: confirm_(b.items || []) });
    case 'ignore': setInboxStatus_(b.ids || [], 'ignored'); return withSnapshot_({});
    case 'save': save_(b.kind, b.item || {}); return withSnapshot_({});
    case 'delete': remove_(b.kind, b.id); return withSnapshot_({});
    case 'batch': (b.ops || []).forEach(runOp_); return withSnapshot_({});
    case 'reparse': return withSnapshot_({ reparsed: reparseInbox_() });
    case 'remindnow': return { reminder: dailyReminders_(true) || { sent: false, count: 0 } };
    default: throw new Error('Unknown action.');
  }
}

function runOp_(op) {
  if (op.action === 'save') save_(op.kind, op.item || {});
  else if (op.action === 'delete') remove_(op.kind, op.id);
  else if (op.action === 'ingest') ingest_(op.text, op.source || 'sms', op.at ? new Date(Number(op.at)) : null, null);
  else if (op.action === 'confirm') confirm_(op.items || []);
  else if (op.action === 'ignore') setInboxStatus_(op.ids || [], 'ignored');
  else throw new Error('Unknown operation.');
}

function withSnapshot_(o) {
  o.entries = readAll_('entry');
  o.inbox = readAll_('inbox').filter(function (x) { return x.status === 'new'; });
  o.holdings = readAll_('holding');
  o.notes = readAll_('note');
  o.accounts = readAll_('account');
  o.features = ['notes', 'accounts', 'reminders'];
  o.lastScan = Number(PropertiesService.getScriptProperties().getProperty('LAST_SCAN') || 0);
  try { var book = ss_(); o.sheetId = book.getId(); o.sheetUrl = book.getUrl(); } catch (e) { }
  return o;
}

/* ---------- Gmail ---------- */
function maybeScan_(force) {
  var last = Number(PropertiesService.getScriptProperties().getProperty('LAST_SCAN') || 0);
  if (!force && Date.now() - last < SCAN_GAP_MS) return false;
  scanGmail_();
  return true;
}

function scanGmail_() {
  var props = PropertiesService.getScriptProperties();
  var query = props.getProperty('GMAIL_QUERY') || DEFAULT_GMAIL_QUERY;
  var label = GmailApp.getUserLabelByName(PROCESSED_LABEL) || GmailApp.createLabel(PROCESSED_LABEL);
  var threads = GmailApp.search(query + ' -label:' + PROCESSED_LABEL, 0, 40);
  threads.forEach(function (thread) {
    thread.getMessages().forEach(function (msg) {
      var body = msg.getPlainBody() || stripHtml_(msg.getBody());
      ingest_(msg.getSubject() + '\n' + emailCore_(body), 'email', msg.getDate(), msg.getId());
    });
    thread.addLabel(label);
  });
  props.setProperty('LAST_SCAN', String(Date.now()));
}

/* ---------- inbox ---------- */
function ingest_(text, source, when, msgId) {
  var parsed = ExpenseParser.parse(String(text || ''), when || new Date());
  if (!parsed) return { skipped: true, reason: 'Not a completed debit or credit.' };
  var dup = findDuplicate_(parsed, msgId);
  if (dup) return { duplicate: true };
  var now = new Date().toISOString();
  var item = {
    id: Utilities.getUuid(), date: parsed.date, time: parsed.time, type: parsed.type, amount: parsed.amount,
    category: parsed.category, description: parsed.description, party: parsed.party, account: parsed.account,
    bank: parsed.bank, mode: parsed.mode, ref: parsed.ref, balance: parsed.balance === null ? '' : parsed.balance,
    source: source === 'email' ? 'email' : 'sms', status: 'new', msgId: msgId || '', entryId: '',
    raw: String(text).slice(0, 1500), received: now, updated: now
  };
  append_('inbox', item);
  return { added: true, item: item };
}

function findDuplicate_(p, msgId) {
  var lists = [readAll_('inbox'), readAll_('entry')];
  for (var l = 0; l < lists.length; l++) {
    for (var i = 0; i < lists[l].length; i++) {
      var e = lists[l][i];
      if (msgId && e.msgId === msgId) return e;
      if (p.ref && e.ref && String(e.ref) === String(p.ref)) return e;
      if (!p.ref && p.account && e.source !== 'manual' && e.type === p.type && Number(e.amount) === p.amount &&
          e.date === p.date && e.account === p.account) return e;
    }
  }
  return null;
}

function confirm_(items) {
  var tab = rows_('inbox'), added = 0, now = new Date().toISOString();
  items.forEach(function (it) {
    for (var i = 0; i < tab.rows.length; i++) {
      var m = tab.rows[i].obj;
      if (m.id !== String(it.id) || m.status !== 'new') continue;
      var entry = {};
      ENTRY_FIELDS.forEach(function (k) { if (m[k] !== undefined) entry[k] = m[k]; });
      var edits = it.entry || {};
      ENTRY_FIELDS.forEach(function (k) { if (edits[k] !== undefined && k !== 'raw' && k !== 'source') entry[k] = edits[k]; });
      var saved = save_('entry', entry);
      m.status = 'added'; m.entryId = saved.id; m.updated = now;
      writeRow_(tab, tab.rows[i].r, m);
      added++;
    }
  });
  return added;
}

/* Reads waiting Inbox items again with the current reader (after an improvement). */
function reparseInbox() { Logger.log('Re-read ' + reparseInbox_() + ' waiting items.'); }
function reparseInbox_() {
  var tab = rows_('inbox'), n = 0, now = new Date().toISOString();
  tab.rows.forEach(function (row) {
    var m = row.obj;
    if (m.status !== 'new' || !m.raw) return;
    var p = ExpenseParser.parse(m.raw, new Date(m.date + 'T12:00:00'));
    if (!p) return;
    ['date', 'time', 'type', 'amount', 'category', 'description', 'party', 'account', 'bank', 'mode', 'ref'].forEach(function (k) { m[k] = p[k]; });
    m.balance = p.balance === null ? '' : p.balance;
    m.updated = now;
    writeRow_(tab, row.r, m); n++;
  });
  return n;
}

function setInboxStatus_(ids, status) {
  var tab = rows_('inbox'), now = new Date().toISOString(), want = {};
  ids.forEach(function (id) { want[String(id)] = 1; });
  tab.rows.forEach(function (row) {
    if (want[row.obj.id] && row.obj.status === 'new') { row.obj.status = status; row.obj.updated = now; writeRow_(tab, row.r, row.obj); }
  });
}

/* ---------- entries and holdings ---------- */
function save_(kind, input) {
  if (kind !== 'entry' && kind !== 'holding' && kind !== 'note' && kind !== 'account') throw new Error('Unknown record type.');
  var fields = kind === 'entry' ? ENTRY_FIELDS : kind === 'note' ? NOTE_FIELDS : kind === 'account' ? ACCOUNT_FIELDS : HOLDING_FIELDS;
  var clean = {};
  fields.forEach(function (k) { if (input[k] !== undefined && input[k] !== null) clean[k] = NUMERIC[k] ? toNum_(input[k]) : String(input[k]); });

  var tab = rows_(kind), now = new Date().toISOString();
  var existing = null;
  if (input.id) for (var i = 0; i < tab.rows.length; i++) if (tab.rows[i].obj.id === String(input.id)) { existing = tab.rows[i]; break; }

  var obj = existing ? existing.obj : { id: String(input.id || Utilities.getUuid()), created: now };
  Object.keys(clean).forEach(function (k) { obj[k] = clean[k]; });
  obj.updated = now;
  if (kind === 'entry') {
    if (!obj.source) obj.source = 'manual';
    obj.status = 'confirmed';
    validateEntry_(obj);
  } else if (kind === 'note') {
    validateNote_(obj);
  } else if (kind === 'account') {
    if (!obj.status) obj.status = 'active';
    if (obj.group !== 'bank' && obj.group !== 'demat') throw new Error('Choose bank or demat.');
    if (!String(obj.name || obj.institution || '').trim()) throw new Error('Please enter the bank or broker name.');
  } else {
    if (!obj.status) obj.status = 'active';
    validateHolding_(obj);
  }
  if (existing) writeRow_(tab, existing.r, obj); else append_(kind, obj);
  return obj;
}

function validateEntry_(o) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(o.date || ''))) throw new Error('A valid date is required.');
  if (!(Number(o.amount) > 0)) throw new Error('Amount must be greater than zero.');
  if (o.type !== 'expense' && o.type !== 'income') throw new Error('Type must be expense or income.');
}

function validateNote_(o) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(o.date || ''))) throw new Error('A valid date is required.');
  if (!String(o.title || '').trim() && !String(o.details || '').trim()) throw new Error('Please write a title or some details.');
  if (o.remind && !/^\d{4}-\d{2}-\d{2}$/.test(o.remind)) throw new Error('The reminder date is not valid.');
}

function validateHolding_(o) {
  if (!String(o.name || '').trim()) throw new Error('Please give the item a name.');
  if (!String(o.type || '').trim()) throw new Error('Please choose a type.');
  if (o.side !== 'asset' && o.side !== 'liability') throw new Error('Side must be asset or liability.');
  ['start', 'end', 'nextDue'].forEach(function (k) {
    if (o[k] && !/^\d{4}-\d{2}-\d{2}$/.test(o[k])) throw new Error('Dates must be valid.');
  });
}

function remove_(kind, id) {
  if (kind !== 'entry' && kind !== 'holding' && kind !== 'note' && kind !== 'account') throw new Error('Unknown record type.');
  var tab = rows_(kind);
  for (var i = tab.rows.length - 1; i >= 0; i--) {
    if (tab.rows[i].obj.id === String(id)) { tab.sheet.deleteRow(tab.rows[i].r); return true; }
  }
  return false;
}

/* Moves "pending" rows written by version 1 into the new Inbox, once. */
function migrate_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('MIGRATED_V2')) return;
  var tab = rows_('entry'), moved = 0;
  for (var i = tab.rows.length - 1; i >= 0; i--) {
    var e = tab.rows[i].obj;
    if (e.status !== 'pending') continue;
    var item = {};
    KINDS.inbox.headers.forEach(function (h) { if (e[h] !== undefined) item[h] = e[h]; });
    item.status = 'new';
    item.msgId = /^gmail:/.test(e.note || '') ? e.note.slice(6) : '';
    item.received = e.created || new Date().toISOString();
    append_('inbox', item);
    tab.sheet.deleteRow(tab.rows[i].r);
    moved++;
  }
  props.setProperty('MIGRATED_V2', String(moved));
}

/* ---------- sheet helpers ---------- */
function getSheet_(kind) {
  var def = KINDS[kind];
  var ss = ss_();
  var sheet = ss.getSheetByName(def.sheet);
  if (!sheet) {
    sheet = ss.insertSheet(def.sheet);
    sheet.getRange(1, 1, 1, def.headers.length).setValues([def.headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else {
    var have = sheet.getDataRange().getValues()[0].map(String);
    var missing = def.headers.filter(function (h) { return have.indexOf(h) < 0; });
    if (missing.length) sheet.getRange(1, have.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
  }
  var heads = sheet.getDataRange().getValues()[0].map(String);
  heads.forEach(function (h, i) {
    if (!NUMERIC[h]) sheet.getRange(1, i + 1, sheet.getMaxRows(), 1).setNumberFormat('@');
  });
  return sheet;
}

var sheetCache_ = {};
function sheetFor_(kind) { return sheetCache_[kind] || (sheetCache_[kind] = getSheet_(kind)); }

function rows_(kind) {
  var sheet = sheetFor_(kind), data = sheet.getDataRange().getValues();
  var headers = data[0].map(String), rows = [];
  for (var r = 1; r < data.length; r++) {
    if (data[r][0] === '' || data[r][0] === null) continue;
    rows.push({ r: r + 1, obj: rowToObj_(headers, data[r]) });
  }
  return { sheet: sheet, headers: headers, rows: rows };
}

function readAll_(kind) { return rows_(kind).rows.map(function (x) { return x.obj; }); }

function append_(kind, obj) {
  var sheet = sheetFor_(kind), headers = sheet.getDataRange().getValues()[0].map(String);
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length).setValues([objToRow_(headers, obj)]);
}

function writeRow_(tab, r, obj) {
  tab.sheet.getRange(r, 1, 1, tab.headers.length).setValues([objToRow_(tab.headers, obj)]);
}

function rowToObj_(headers, row) {
  var o = {}, tz = Session.getScriptTimeZone();
  headers.forEach(function (h, i) {
    var v = row[i];
    if (v instanceof Date) {
      v = h === 'time' ? Utilities.formatDate(v, tz, 'HH:mm') : DATE_KEYS[h] ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v.toISOString();
    }
    o[h] = NUMERIC[h] ? (v === '' || v === null || v === undefined ? '' : Number(v)) : (v === null || v === undefined ? '' : String(v));
  });
  return o;
}

function objToRow_(headers, o) {
  return headers.map(function (h) { return o[h] === undefined || o[h] === null ? '' : o[h]; });
}

function toNum_(v) {
  if (v === '' || v === null || v === undefined) return '';
  var n = Number(String(v).replace(/,/g, ''));
  return isNaN(n) ? '' : Math.round(n * 100) / 100;
}

function emailCore_(body) {
  var t = String(body || '').replace(/\s+/g, ' ');
  var cut = t.search(/disclaimer|this is a system[- ]generated|please do not reply|do not reply to this/i);
  if (cut > 80) t = t.slice(0, cut);
  return t.slice(0, 900);
}

function stripHtml_(html) {
  return String(html || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8377;|&#x20b9;/gi, 'Rs ');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
