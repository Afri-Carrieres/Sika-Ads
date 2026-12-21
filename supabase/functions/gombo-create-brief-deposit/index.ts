import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  getAuthenticatedUserId,
  getCorsHeaders,
  getServiceClient,
  gomboFetch,
} from '../_shared/briefPayments.ts';

serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
      status: 405, headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }

  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const userId = await getAuthenticatedUserId(authorization);
    if (!userId) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const body = await req.json();
    const briefId = typeof body.briefId === 'string' ? body.briefId : '';
    const phone = typeof body.recipient_number === 'string' ? body.recipient_number.trim() : '';
    const operator = typeof body.operator === 'string' ? body.operator.toLowerCase() : '';
    const country = typeof body.country === 'string' ? body.country.toUpperCase() : '';
    if (!briefId || !phone || country !== 'TG' || !['yas', 'moov'].includes(operator)) {
      return new Response(JSON.stringify({ error: 'invalid_payment_request' }), {
        status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const service = getServiceClient();
    const { data: brief, error: briefError } = await service
      .from('briefs')
      .select('id,organization_id,status,total_due,payment_reference,internal_payment_reference')
      .eq('id', briefId)
      .maybeSingle();
    if (briefError) throw briefError;
    if (!brief) {
      return new Response(JSON.stringify({ error: 'brief_not_found' }), {
        status: 404, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const { data: membership, error: membershipError } = await service
      .from('organization_members')
      .select('member_role')
      .eq('organization_id', brief.organization_id)
      .eq('user_id', userId)
      .maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership || !['owner', 'manager'].includes(membership.member_role)) {
      return new Response(JSON.stringify({ error: 'not_authorized' }), {
        status: 403, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const { data: organization, error: organizationError } = await service
      .from('organizations')
      .select('status')
      .eq('id', brief.organization_id)
      .single();
    if (organizationError) throw organizationError;
    if (organization.status !== 'active') {
      return new Response(JSON.stringify({ error: 'organization_inactive' }), {
        status: 403, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }
    if (brief.status !== 'pending_payment') {
      if (['open', 'in_progress', 'completed'].includes(brief.status)
          && (brief.payment_reference || brief.internal_payment_reference)) {
        return new Response(JSON.stringify({
          reference: brief.payment_reference || brief.internal_payment_reference,
          funded: true,
        }), {
          status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders },
        });
      }
      return new Response(JSON.stringify({ error: 'brief_not_payable' }), {
        status: 409, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const existingReference = brief.payment_reference || brief.internal_payment_reference;
    if (existingReference) {
      return new Response(JSON.stringify({ reference: existingReference, existing: true }), {
        status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const amount = Math.round(Number(brief.total_due));
    if (!Number.isFinite(amount) || amount <= 0) {
      return new Response(JSON.stringify({ error: 'invalid_brief_amount' }), {
        status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const internalReference = `BRF-${brief.id.slice(0, 8)}-${Date.now()}`;
    const { data: reservedBrief, error: reserveError } = await service
      .from('briefs')
      .update({ internal_payment_reference: internalReference })
      .eq('id', brief.id)
      .eq('status', 'pending_payment')
      .is('payment_reference', null)
      .is('internal_payment_reference', null)
      .select('id')
      .maybeSingle();
    if (reserveError) throw reserveError;
    if (!reservedBrief) {
      return new Response(JSON.stringify({ error: 'payment_already_in_progress' }), {
        status: 409, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    let result: Record<string, unknown>;
    try {
      result = await gomboFetch('mobile-services/mobile-deposit/', {
        amount,
        currency: 'XOF',
        number: phone,
        recipient_number: phone,
        operator,
        country,
        transaction_ref: internalReference,
        callback_url: Deno.env.get('GOMBO_WEBHOOK_URL') || '',
      });
      if (result._httpOk !== true) {
        throw new Error(String(result.message || `Gombo returned HTTP ${result._httpStatus || 'error'}`));
      }
    } catch (paymentError) {
      const { error: releaseError } = await service
        .from('briefs')
        .update({ internal_payment_reference: null })
        .eq('id', brief.id)
        .eq('internal_payment_reference', internalReference);
      if (releaseError) console.error('Unable to release failed brief payment reservation:', releaseError);
      throw paymentError;
    }

    const operatorPrefix = operator === 'moov' ? 'GOMBOMOOV' : 'GOMBOYAS';
    const reference = String(result.reference || `${operatorPrefix}-${internalReference}`).trim();
    const { error: saveReferenceError } = await service
      .from('briefs')
      .update({ payment_reference: reference })
      .eq('id', brief.id)
      .eq('internal_payment_reference', internalReference);
    if (saveReferenceError) {
      console.error('Gombo payment was created but its canonical reference was not stored:', saveReferenceError);
      return new Response(JSON.stringify({
        reference: internalReference,
        existing: true,
        warning: 'Le paiement a été lancé, vérifiez sa confirmation.',
      }), {
        status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const { _httpOk, _httpStatus, ...responsePayload } = result;
    return new Response(JSON.stringify({ ...responsePayload, reference }), {
      status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  } catch (error) {
    console.error('gombo-create-brief-deposit error:', error);
    return new Response(JSON.stringify({ error: 'payment_initialization_failed' }), {
      status: 500, headers: { 'Content-Type': 'application/json', ...getCorsHeaders(req.headers.get('Origin')) },
    });
  }
});
