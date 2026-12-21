import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGINS = [
  'https://www.sika-ads.com',
  'https://sikaads-7b9bc.web.app',
  'https://sikaads-7b9bc.firebaseapp.com',
  'http://localhost:5173',
  'http://localhost:3000',
];

function tokenize(value: unknown): Set<string> {
  return new Set(
    String(value || '')
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
  );
}

function isGomboSuccess(status: unknown, message?: unknown): boolean {
  const tokens = new Set([...tokenize(status), ...tokenize(message)]);
  return ['SUCCESS', 'SUCCESSFUL', 'COMPLETED', 'APPROVED', 'VALIDATED'].some(k => tokens.has(k));
}

function isGomboFailure(status: unknown, message?: unknown): boolean {
  const tokens = new Set([...tokenize(status), ...tokenize(message)]);
  return ['FAILED', 'FAILURE', 'CANCELLED', 'CANCELED', 'ECHOUA', 'ECHOUER', 'ECHOUE', 'ANNULE', 'ECHEC', 'REJECTED'].some(k => tokens.has(k));
}

async function verifyHmac(payload: string, signature: string | null): Promise<boolean> {
  const secret = Deno.env.get('GOMBO_WEBHOOK_SECRET');
  if (!secret || !signature) return false;

  const encoder = new TextEncoder();
  const keyData = encoder.encode(secret);
  const msgData = encoder.encode(payload);

  const cryptoKey = await crypto.subtle.importKey(
    'raw', keyData, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, msgData);
  const expected = Array.from(new Uint8Array(sig))
    .map(b => b.toString(16).padStart(2, '0')).join('');

  if (expected.length !== signature.length) return false;

  let result = 0;
  for (let i = 0; i < expected.length; i++) {
    result |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  }
  return result === 0;
}

serve(async (req: Request) => {
  const origin = req.headers.get('Origin');
  const corsHeaders: Record<string, string> = {
    'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.includes(origin) ? origin : 'https://www.sika-ads.com',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
  }

  const rawBody = await req.text();
  const signature = req.headers.get('x-gombo-signature');

  const webhookSecret = Deno.env.get('GOMBO_WEBHOOK_SECRET');
  if (!webhookSecret) {
    return new Response(JSON.stringify({ error: 'webhook_not_configured' }), {
      status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
    });
  }
  if (!signature) {
    return new Response(JSON.stringify({ error: 'missing_signature' }), {
      status: 401, headers: { 'Content-Type': 'application/json', ...corsHeaders }
    });
  }
  if (!await verifyHmac(rawBody, signature)) {
    return new Response(JSON.stringify({ error: 'invalid_signature' }), {
      status: 401, headers: { 'Content-Type': 'application/json', ...corsHeaders }
    });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return new Response(JSON.stringify({ error: 'invalid_json' }), {
      status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders }
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  const { status, transaction_ref, reference, transaction_reference, status_message, message, error } = body;
  const refToUse = (transaction_reference || transaction_ref || reference || (body as Record<string, unknown>).txn_ref || (body as Record<string, unknown>).ref) as string;
  const internalRefFromCanonical = refToUse.replace(/^(?:GOMBOYAS|GOMBOMOOV)-/i, '');
  const statusToCheck = String(status || message || '').trim();
  const messageToCheck = String(status_message || message || error || '').trim();

  if (!refToUse) {
    return new Response(JSON.stringify({ error: 'missing_reference' }), {
      status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders }
    });
  }

  if (isGomboSuccess(statusToCheck, messageToCheck)) {
    let { data: brief, error: briefLookupError } = await supabase
      .from('briefs')
      .select('id,status,payment_reference,internal_payment_reference')
      .eq('payment_reference', refToUse)
      .maybeSingle();
    if (briefLookupError) {
      console.error('Gombo webhook could not find brief by payment reference:', briefLookupError);
      return new Response(JSON.stringify({ error: 'brief_lookup_failed' }), {
        status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    if (!brief) {
      let { data: byInternalReference, error: internalLookupError } = await supabase
        .from('briefs')
        .select('id,status,payment_reference,internal_payment_reference')
        .eq('internal_payment_reference', refToUse)
        .maybeSingle();
      if (internalLookupError) {
        console.error('Gombo webhook could not find brief by internal reference:', internalLookupError);
        return new Response(JSON.stringify({ error: 'brief_lookup_failed' }), {
          status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }
      if (!byInternalReference && internalRefFromCanonical !== refToUse) {
        const fallback = await supabase
          .from('briefs')
          .select('id,status,payment_reference,internal_payment_reference')
          .eq('internal_payment_reference', internalRefFromCanonical)
          .maybeSingle();
        byInternalReference = fallback.data;
        internalLookupError = fallback.error;
        if (internalLookupError) {
          console.error('Gombo webhook could not find brief by normalized reference:', internalLookupError);
          return new Response(JSON.stringify({ error: 'brief_lookup_failed' }), {
            status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
          });
        }
      }
      brief = byInternalReference;
    }

    if (brief) {
      if (brief.status === 'pending_payment') {
        const paymentReference = brief.payment_reference || brief.internal_payment_reference;
        if (!paymentReference) {
          return new Response(JSON.stringify({ error: 'brief_payment_reference_missing' }), {
            status: 409, headers: { 'Content-Type': 'application/json', ...corsHeaders }
          });
        }

        const { error: fundingError } = await supabase.rpc('fund_brief', {
          p_brief_id: brief.id,
          p_payment_reference: paymentReference,
        });
        if (fundingError) {
          const { data: updatedBrief } = await supabase
            .from('briefs')
            .select('status')
            .eq('id', brief.id)
            .single();
          if (updatedBrief?.status === 'pending_payment') {
            console.error('Gombo webhook could not fund brief:', fundingError);
            return new Response(JSON.stringify({ error: 'brief_funding_failed' }), {
              status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
            });
          }
        }
      } else if (!['open', 'in_progress', 'completed'].includes(brief.status)) {
        return new Response(JSON.stringify({ error: 'brief_not_payable' }), {
          status: 409, headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }

      return new Response(JSON.stringify({ success: true, briefId: brief.id }), {
        status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    const { data: campaigns } = await supabase
      .from('campaigns').select('id').eq('paymentReference', refToUse).limit(1);

    if (!campaigns || campaigns.length === 0) {
      return new Response(JSON.stringify({ error: 'campaign_not_found' }), {
        status: 404, headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    await supabase.from('campaigns').update({
      paymentStatus: 'paid',
      campaignPaymentStatus: 'payment_received',
      status: 'active',
      paymentConfirmed: true,
      paymentConfirmedAt: new Date().toISOString(),
      paymentConfirmedBy: 'gombo_webhook_auto',
    }).eq('id', campaigns[0].id);

    return new Response(JSON.stringify({ success: true, campaignId: campaigns[0].id }), {
      status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders }
    });
  }

  if (isGomboFailure(statusToCheck, messageToCheck)) {
    let { data: brief, error: briefLookupError } = await supabase
      .from('briefs')
      .select('id,status,internal_payment_reference')
      .eq('payment_reference', refToUse)
      .maybeSingle();
    if (briefLookupError) {
      console.error('Gombo webhook could not find failed brief payment:', briefLookupError);
      return new Response(JSON.stringify({ error: 'brief_lookup_failed' }), {
        status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    if (!brief) {
      let { data: byInternalReference, error: internalLookupError } = await supabase
        .from('briefs')
        .select('id,status,internal_payment_reference')
        .eq('internal_payment_reference', refToUse)
        .maybeSingle();
      if (internalLookupError) {
        console.error('Gombo webhook could not find failed brief by internal reference:', internalLookupError);
        return new Response(JSON.stringify({ error: 'brief_lookup_failed' }), {
          status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }
      if (!byInternalReference && internalRefFromCanonical !== refToUse) {
        const fallback = await supabase
          .from('briefs')
          .select('id,status,internal_payment_reference')
          .eq('internal_payment_reference', internalRefFromCanonical)
          .maybeSingle();
        byInternalReference = fallback.data;
        internalLookupError = fallback.error;
        if (internalLookupError) {
          console.error('Gombo webhook could not find failed brief by normalized reference:', internalLookupError);
          return new Response(JSON.stringify({ error: 'brief_lookup_failed' }), {
            status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
          });
        }
      }
      brief = byInternalReference;
    }

    if (brief && brief.status === 'pending_payment') {
      const { error: clearPaymentError } = await supabase
        .from('briefs')
        .update({ payment_reference: null, internal_payment_reference: null })
        .eq('id', brief.id)
        .eq('internal_payment_reference', brief.internal_payment_reference);
      if (clearPaymentError) {
        console.error('Gombo webhook could not clear failed brief payment:', clearPaymentError);
        return new Response(JSON.stringify({ error: 'brief_payment_update_failed' }), {
          status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }

      return new Response(JSON.stringify({ success: false, briefId: brief.id, error: 'payment_failed' }), {
        status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    const { data: campaigns } = await supabase
      .from('campaigns').select('id').eq('paymentReference', refToUse).limit(1);

    if (campaigns && campaigns.length > 0) {
      await supabase.from('campaigns').update({
        paymentStatus: 'failed',
        campaignPaymentStatus: 'payment_failed',
        paymentError: String(messageToCheck || statusToCheck || 'Unknown error'),
      }).eq('id', campaigns[0].id);
    }

    return new Response(JSON.stringify({ success: false, error: 'payment_failed' }), {
      status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders }
    });
  }

  return new Response(JSON.stringify({ accepted: true, message: 'Status pending' }), {
    status: 202, headers: { 'Content-Type': 'application/json', ...corsHeaders }
  });
});
