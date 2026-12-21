import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  extractTransactionStatus,
  getAuthenticatedUserId,
  getCorsHeaders,
  getServiceClient,
  gomboFetch,
  isTransactionFailure,
  isTransactionNotFound,
  isTransactionSuccess,
} from '../_shared/briefPayments.ts';

const jsonResponse = (body: Record<string, unknown>, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405, corsHeaders);

  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization) return jsonResponse({ error: 'unauthorized' }, 401, corsHeaders);

    const userId = await getAuthenticatedUserId(authorization);
    if (!userId) return jsonResponse({ error: 'unauthorized' }, 401, corsHeaders);

    const body = await req.json();
    const briefId = typeof body.briefId === 'string' ? body.briefId : '';
    const transactionReference = typeof body.transactionReference === 'string'
      ? body.transactionReference.trim()
      : '';
    if (!briefId || !transactionReference) {
      return jsonResponse({ error: 'invalid_payment_validation_request' }, 400, corsHeaders);
    }

    const service = getServiceClient();
    const { data: brief, error: briefError } = await service
      .from('briefs')
      .select('id,organization_id,status,payment_reference,internal_payment_reference')
      .eq('id', briefId)
      .maybeSingle();
    if (briefError) throw briefError;
    if (!brief) return jsonResponse({ error: 'brief_not_found' }, 404, corsHeaders);

    const { data: membership, error: membershipError } = await service
      .from('organization_members')
      .select('member_role')
      .eq('organization_id', brief.organization_id)
      .eq('user_id', userId)
      .maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership || !['owner', 'manager'].includes(membership.member_role)) {
      return jsonResponse({ error: 'not_authorized' }, 403, corsHeaders);
    }

    const matchesCurrentPayment = transactionReference === brief.payment_reference
      || transactionReference === brief.internal_payment_reference;
    if (brief.status !== 'pending_payment') {
      return brief.status !== 'draft' && matchesCurrentPayment
        ? jsonResponse({ status: 'funded', message: 'Brief déjà financé.' }, 200, corsHeaders)
        : jsonResponse({ error: 'brief_not_payable' }, 409, corsHeaders);
    }
    if (!matchesCurrentPayment) {
      return jsonResponse({ error: 'payment_reference_mismatch' }, 403, corsHeaders);
    }

    const paymentStatus = await gomboFetch('mobile-services/check-transaction-status/', {
      transaction_reference: transactionReference,
    });
    if (isTransactionNotFound(paymentStatus)) {
      return jsonResponse({ status: 'pending', message: 'Confirmation Gombo en attente.' }, 200, corsHeaders);
    }
    if (paymentStatus._httpOk !== true) {
      throw new Error(String(paymentStatus.message || `Gombo returned HTTP ${paymentStatus._httpStatus || 'error'}`));
    }

    const transactionStatus = extractTransactionStatus(paymentStatus);
    if (isTransactionSuccess(transactionStatus)) {
      const paymentReference = brief.payment_reference || brief.internal_payment_reference;
      if (!paymentReference) throw new Error('Payment reference was lost before funding.');

      const { error: fundingError } = await service.rpc('fund_brief', {
        p_brief_id: brief.id,
        p_payment_reference: paymentReference,
      });
      if (fundingError) {
        const { data: updatedBrief, error: reloadError } = await service
          .from('briefs')
          .select('status,payment_reference')
          .eq('id', brief.id)
          .single();
        if (reloadError) throw reloadError;
        if (updatedBrief.status === 'pending_payment') throw fundingError;
      }

      return jsonResponse({ status: 'funded', message: 'Paiement confirmé et brief ouvert.' }, 200, corsHeaders);
    }

    if (isTransactionFailure(transactionStatus)) {
      const { error: clearReferenceError } = await service
        .from('briefs')
        .update({ payment_reference: null, internal_payment_reference: null })
        .eq('id', brief.id)
        .eq('internal_payment_reference', brief.internal_payment_reference);
      if (clearReferenceError) throw clearReferenceError;
      return jsonResponse({ status: 'failed', message: 'Le paiement a échoué. Vous pouvez réessayer.' }, 200, corsHeaders);
    }

    return jsonResponse({ status: 'pending', message: 'Confirmation Gombo en attente.' }, 200, corsHeaders);
  } catch (error) {
    console.error('validate-brief-payment error:', error);
    return jsonResponse(
      { error: 'payment_validation_failed' },
      500,
      getCorsHeaders(req.headers.get('Origin')),
    );
  }
});
