const { getSupabaseClient, checkAccess, jsonResponse } = require('./_shared');
const {
  CONTACT_TABLE,
  validateNewContact,
  normalizeContact,
  isMissingContactTable,
} = require('./_contact-history');

const MIGRATION_MESSAGE = 'Contact history is not set up yet. Apply the customer_contact_log migration, then try again.';

exports.handler = async (event) => {
  const denied = checkAccess(event);
  if (denied) return denied;
  if (event.httpMethod !== 'POST') return jsonResponse(405, { error: 'POST only' });

  let body;
  try {
    body = JSON.parse(event.body);
  } catch (e) {
    return jsonResponse(400, { error: 'Invalid JSON body' });
  }

  const problem = validateNewContact(body);
  if (problem) return jsonResponse(400, { error: problem });

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from(CONTACT_TABLE)
      .insert(normalizeContact(body))
      .select('id, customer_id, contacted_on, note, created_at')
      .single();

    if (error) {
      if (isMissingContactTable(error)) return jsonResponse(503, { error: MIGRATION_MESSAGE });
      if (error.code === '23503') return jsonResponse(400, { error: 'Customer not found.' });
      return jsonResponse(500, { error: error.message });
    }

    return jsonResponse(201, { contact: data });
  } catch (err) {
    return jsonResponse(500, { error: err.message });
  }
};
