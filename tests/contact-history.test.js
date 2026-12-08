const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {
  appendContact,
  sortContactHistory,
  latestContact,
  attachLatestContacts,
  validateNewContact,
  normalizeContact,
  applyContactQuery,
  isMissingContactTable,
} = require('../netlify/functions/_contact-history');

const older = {
  id: 'note-1',
  customer_id: 'cust-a',
  contacted_on: '2026-01-15',
  note: 'Called about the annual service.',
  created_at: '2026-01-15T15:00:00.000Z',
};

const newer = {
  id: 'note-2',
  customer_id: 'cust-a',
  contacted_on: '2026-03-02',
  note: 'Emailed a visit window.',
  created_at: '2026-03-02T18:30:00.000Z',
};

test('adding a contact keeps the earlier notes', () => {
  const afterFirst = appendContact([], older);
  const afterSecond = appendContact(afterFirst, newer);

  assert.deepEqual(afterFirst, [older]);
  assert.equal(afterFirst.length, 1);
  assert.deepEqual(afterSecond, [older, newer]);
  assert.equal(afterSecond[0], older);
  assert.equal(afterSecond[1], newer);
});

test('adding a contact does not change the array it was added to', () => {
  const history = [older];
  const next = appendContact(history, newer);
  assert.deepEqual(history, [older]);
  assert.notEqual(next, history);
});

test('history is newest first, including two notes on the same date', () => {
  const sameDayLater = {
    id: 'note-3',
    customer_id: 'cust-a',
    contacted_on: '2026-03-02',
    note: 'Stopped by the site the same afternoon.',
    created_at: '2026-03-02T21:00:00.000Z',
  };
  const history = appendContact(appendContact(appendContact([], newer), older), sameDayLater);
  const sorted = sortContactHistory(history);

  assert.deepEqual(sorted.map((entry) => entry.id), ['note-3', 'note-2', 'note-1']);
  assert.equal(latestContact(history).note, sameDayLater.note);
});

test('the latest note drives the Last contacted column', () => {
  const generators = [
    { id: 'gen-1', customer_id: 'cust-a', serial_number: 'SN-1', first_name: 'Ada' },
    { id: 'gen-2', customer_id: 'cust-b', serial_number: 'SN-2', first_name: 'Grace' },
    { id: 'gen-3', customer_id: null, serial_number: 'SN-3' },
  ];
  const otherCustomer = {
    id: 'note-9',
    customer_id: 'cust-b',
    contacted_on: '2025-11-01',
    note: 'Left a voicemail.',
    created_at: '2025-11-01T12:00:00.000Z',
  };

  const rows = attachLatestContacts(generators, [older, newer, otherCustomer]);

  assert.equal(rows[0].serial_number, 'SN-1');
  assert.equal(rows[0].first_name, 'Ada');
  assert.equal(rows[0].last_contacted_on, '2026-03-02');
  assert.equal(rows[0].last_contact_note, 'Emailed a visit window.');
  assert.equal(rows[0].contact_count, 2);

  assert.equal(rows[1].last_contacted_on, '2025-11-01');
  assert.equal(rows[1].last_contact_note, 'Left a voicemail.');
  assert.equal(rows[1].contact_count, 1);

  assert.equal(rows[2].last_contacted_on, null);
  assert.equal(rows[2].last_contact_note, null);
  assert.equal(rows[2].contact_count, 0);
  assert.equal(generators[0].last_contacted_on, undefined);
});

test('two generators for one customer share the latest note, and an older note added later does not replace it', () => {
  const generators = [
    { id: 'gen-1', customer_id: 'cust-a', serial_number: 'SN-1' },
    { id: 'gen-2', customer_id: 'cust-a', serial_number: 'SN-2' },
  ];
  const history = appendContact(appendContact([], newer), older);
  const rows = attachLatestContacts(generators, history);
  assert.equal(rows[0].last_contacted_on, '2026-03-02');
  assert.equal(rows[0].last_contact_note, newer.note);
  assert.equal(rows[1].last_contacted_on, '2026-03-02');
  assert.equal(rows[1].last_contact_note, newer.note);
  assert.equal(rows[0].contact_count, 2);
  assert.deepEqual(sortContactHistory(history).map((entry) => entry.note), [newer.note, older.note]);
});

test('a customer with no contact history gets an empty Last contacted value', () => {
  const [row] = attachLatestContacts(
    [{ id: 'gen-1', customer_id: 'cust-a', serial_number: 'SN-1' }],
    [],
  );
  assert.equal(row.last_contacted_on, null);
  assert.equal(row.last_contact_note, null);
  assert.equal(row.contact_count, 0);
  assert.equal(row.serial_number, 'SN-1');
});

test('a contact query problem does not drop the customer list', () => {
  const generators = [{ id: 'gen-1', customer_id: 'cust-a', review_status: 'clean' }];

  const missing = applyContactQuery(generators, {
    data: null,
    error: { code: 'PGRST205', message: "Could not find the table 'public.customer_contact_log' in the schema cache" },
  });
  assert.deepEqual(missing.generators, generators);
  assert.equal(missing.contact_history_error, null);
  assert.equal(isMissingContactTable({ code: '42P01', message: 'relation "public.customer_contact_log" does not exist' }), true);

  const otherError = applyContactQuery(generators, {
    data: null,
    error: { code: '57014', message: 'canceling statement due to statement timeout' },
  });
  assert.equal(otherError.generators[0].review_status, 'clean');
  assert.equal(otherError.generators[0].last_contacted_on, undefined);
  assert.equal(otherError.contact_history_error, 'canceling statement due to statement timeout');

  const ready = applyContactQuery(generators, { data: [older, newer], error: null });
  assert.equal(ready.contact_history_error, null);
  assert.equal(ready.generators[0].last_contacted_on, '2026-03-02');
  assert.equal(ready.generators[0].last_contact_note, 'Emailed a visit window.');
});

test('a new contact requires a real date and a note, and the saved note is trimmed', () => {
  assert.equal(validateNewContact({ customer_id: 'cust-a', contacted_on: '2026-04-01', note: '  Called  ' }), null);
  assert.equal(validateNewContact({ contacted_on: '2026-04-01', note: 'Called' }), 'customer_id is required.');
  assert.equal(validateNewContact({ customer_id: 'cust-a', contacted_on: '', note: 'Called' }), 'A contact date is required (YYYY-MM-DD).');
  assert.equal(validateNewContact({ customer_id: 'cust-a', contacted_on: '2026-02-31', note: 'Called' }), 'A contact date is required (YYYY-MM-DD).');
  assert.equal(validateNewContact({ customer_id: 'cust-a', contacted_on: '2026-04-01', note: '   ' }), 'A note about the outreach is required.');
  assert.deepEqual(
    normalizeContact({ customer_id: ' cust-a ', contacted_on: '2026-04-01', note: '  Site visit  ' }),
    { customer_id: 'cust-a', contacted_on: '2026-04-01', note: 'Site visit' },
  );
});

test('the main customer table has Last contacted as the rightmost column', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  const header = html.match(/<thead>[\s\S]*?<\/thead>/);
  assert.ok(header, 'customer table header should exist');
  assert.match(header[0], /Last contacted<\/th>\s*<\/tr>/);
  assert.match(html, /id="contact-history"/);
  assert.match(html, /Add contact note/);
});
