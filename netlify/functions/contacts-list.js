const { getSupabaseClient, checkAccess, jsonResponse } = require('./_shared');
const { CONTACT_TABLE, sortContactHistory, isMissingContactTable } = require('./_contact-history');

const MIGRATION_MESSAGE = 'Contact history is not set up yet. Apply the customer_contact_log migration, then try again.';

exports.handler = async (event) => {
  const denied = checkAccess(event);
  if (denied) return denied;

  const customerId = (event.queryStringParameters || {}).customer_id;
  if (!customerId) return jsonResponse(400, { error: 'customer_id query param is required.' });

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from(CONTACT_TABLE)
      .select('id, customer_id, contacted_on, note, created_at')
      .eq('customer_id', customerId);

    if (error) {
      if (isMissingContactTable(error)) return jsonResponse(503, { error: MIGRATION_MESSAGE });
      return jsonResponse(500, { error: error.message });
    }

    return jsonResponse(200, { contacts: sortContactHistory(data || []) });
  } catch (err) {
    return jsonResponse(500, { error: err.message });
  }
};
