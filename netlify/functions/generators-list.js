const { getSupabaseClient, checkAccess, jsonResponse } = require('./_shared');
const { CONTACT_TABLE, applyContactQuery } = require('./_contact-history');

exports.handler = async (event) => {
  const denied = checkAccess(event);
  if (denied) return denied;

  try {
    const supabase = getSupabaseClient();
    const showArchived = (event.queryStringParameters || {}).include_archived === 'yes';
    let query = supabase.from('generator_search_view').select('*');
    if (!showArchived) query = query.eq('archived', false);
    const { data, error } = await query
      .order('review_priority', { ascending: false, nullsFirst: false })
      .order('install_date', { ascending: false, nullsFirst: false });

    if (error) return jsonResponse(500, { error: error.message });

    // Latest outreach is attached in the response. The search view and the
    // generator rows themselves are not modified. A problem reading contact
    // history leaves the customer list in place.
    let contactResult;
    try {
      contactResult = await supabase
        .from(CONTACT_TABLE)
        .select('id, customer_id, contacted_on, note, created_at');
    } catch (contactErr) {
      contactResult = { data: null, error: { message: contactErr.message } };
    }
    return jsonResponse(200, applyContactQuery(data, contactResult));
  } catch (err) {
    return jsonResponse(500, { error: err.message });
  }
};
