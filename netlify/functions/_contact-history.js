// Pure helpers for customer outreach history.
// Each contact is its own row. Nothing here updates or deletes an earlier note.

const CONTACT_TABLE = 'customer_contact_log';

function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function validateNewContact(input) {
  const source = input || {};
  if (!source.customer_id || !String(source.customer_id).trim()) {
    return 'customer_id is required.';
  }
  const contactedOn = source.contacted_on == null ? '' : String(source.contacted_on).trim();
  if (!isIsoDate(contactedOn)) {
    return 'A contact date is required (YYYY-MM-DD).';
  }
  const note = source.note == null ? '' : String(source.note).trim();
  if (!note) {
    return 'A note about the outreach is required.';
  }
  return null;
}

function normalizeContact(input) {
  return {
    customer_id: String(input.customer_id).trim(),
    contacted_on: String(input.contacted_on).trim(),
    note: String(input.note).trim(),
  };
}

// Returns a new array. The previous history is left untouched.
function appendContact(history, entry) {
  const prior = Array.isArray(history) ? history : [];
  return prior.concat([entry]);
}

function contactSortKey(entry) {
  return [
    entry && entry.contacted_on ? String(entry.contacted_on) : '',
    entry && entry.created_at ? String(entry.created_at) : '',
    entry && entry.id ? String(entry.id) : '',
  ];
}

function compareContactsNewestFirst(a, b) {
  const aKey = contactSortKey(a);
  const bKey = contactSortKey(b);
  for (let i = 0; i < aKey.length; i += 1) {
    if (aKey[i] === bKey[i]) continue;
    return aKey[i] < bKey[i] ? 1 : -1;
  }
  return 0;
}

function sortContactHistory(entries) {
  const list = Array.isArray(entries) ? entries.slice() : [];
  list.sort(compareContactsNewestFirst);
  return list;
}

function latestContact(entries) {
  const sorted = sortContactHistory(entries);
  return sorted.length ? sorted[0] : null;
}

// Copies each generator and adds the latest outreach for its customer.
// Generators with no history get null dates and notes.
function attachLatestContacts(generators, contacts) {
  const byCustomer = new Map();
  for (const entry of contacts || []) {
    if (!entry || !entry.customer_id) continue;
    const existing = byCustomer.get(entry.customer_id);
    if (existing) existing.push(entry);
    else byCustomer.set(entry.customer_id, [entry]);
  }

  return (generators || []).map((generator) => {
    const history = generator && generator.customer_id
      ? (byCustomer.get(generator.customer_id) || [])
      : [];
    const latest = latestContact(history);
    return Object.assign({}, generator, {
      last_contacted_on: latest ? latest.contacted_on : null,
      last_contact_note: latest ? latest.note : null,
      contact_count: history.length,
    });
  });
}

function isMissingContactTable(error) {
  if (!error) return false;
  const code = String(error.code || '');
  if (code === '42P01' || code === 'PGRST205') return true;
  const message = String(error.message || '').toLowerCase();
  return message.includes(CONTACT_TABLE) && (
    message.includes('does not exist')
    || message.includes('could not find')
    || message.includes('schema cache')
  );
}

// Keeps the generator list working before the migration is applied, and
// when the contact query fails for any other reason. A contact-history
// problem must not hide the customers Daryl already uses.
function applyContactQuery(generators, contactResult) {
  const rows = Array.isArray(generators) ? generators : [];
  if (contactResult && contactResult.error) {
    if (isMissingContactTable(contactResult.error)) {
      return { generators: rows, contact_history_error: null };
    }
    return {
      generators: rows,
      contact_history_error: contactResult.error.message || 'Could not load contact history.',
    };
  }
  return {
    generators: attachLatestContacts(rows, (contactResult && contactResult.data) || []),
    contact_history_error: null,
  };
}

module.exports = {
  CONTACT_TABLE,
  validateNewContact,
  normalizeContact,
  appendContact,
  sortContactHistory,
  latestContact,
  attachLatestContacts,
  isMissingContactTable,
  applyContactQuery,
};
