import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getAuthenticatedUserId, getCorsHeaders } from '../_shared/briefPayments.ts';

const jsonResponse = (body: Record<string, unknown>, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json' },
  });

serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405, corsHeaders);
  }

  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization || !await getAuthenticatedUserId(authorization)) {
      return jsonResponse({ error: 'unauthorized' }, 401, corsHeaders);
    }

    const payload = await req.json();
    const organizationId = typeof payload.organizationId === 'string' ? payload.organizationId : '';
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    const memberRole = typeof payload.memberRole === 'string' ? payload.memberRole : '';
    if (
      !organizationId
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !['owner', 'manager', 'viewer'].includes(memberRole)
    ) {
      return jsonResponse({ error: 'invalid_invitation_request' }, 400, corsHeaders);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error('Supabase Edge Function environment is not configured.');
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: invitation, error: createError } = await supabase.rpc(
      'create_organization_invitation',
      {
        p_organization_id: organizationId,
        p_email: email,
        p_member_role: memberRole,
      },
    );
    if (createError) {
      const forbidden = createError.code === '42501';
      return jsonResponse(
        { error: createError.message },
        forbidden ? 403 : 400,
        corsHeaders,
      );
    }

    const token = invitation && typeof invitation.token === 'string' ? invitation.token : '';
    const invitationId = invitation && typeof invitation.id === 'string' ? invitation.id : '';
    if (!token || !invitationId) {
      throw new Error('Invitation creation returned an invalid response.');
    }

    const { error: emailError } = await supabase.functions.invoke('send-email', {
      body: { type: 'organization_invitation', data: { token } },
    });
    if (emailError) {
      console.error('organization-invitations: email delivery failed', emailError);
      const { error: revokeError } = await supabase.rpc('revoke_organization_invitation', {
        p_invitation_id: invitationId,
      });
      if (revokeError) {
        console.error('organization-invitations: failed to revoke unsent invitation', revokeError);
      }
      return jsonResponse({ error: 'invitation_email_delivery_failed' }, 502, corsHeaders);
    }

    return jsonResponse({ success: true }, 200, corsHeaders);
  } catch (error) {
    console.error('organization-invitations: request failed', error);
    return jsonResponse({ error: 'internal_error' }, 500, corsHeaders);
  }
});
