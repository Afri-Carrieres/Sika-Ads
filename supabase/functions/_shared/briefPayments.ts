import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const ALLOWED_ORIGINS = [
  'https://www.sika-ads.com',
  'https://sikaads-7b9bc.web.app',
  'https://sikaads-7b9bc.firebaseapp.com',
  'http://localhost:5173',
  'http://localhost:3000',
];

const GOMBO_BASE_URL = 'https://api.gomboplus.com/api';

export const getCorsHeaders = (origin: string | null): Record<string, string> => ({
  'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.includes(origin) ? origin : 'https://www.sika-ads.com',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
});

export const getServiceClient = () => createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

export const getAuthenticatedUserId = async (authorization: string): Promise<string | null> => {
  const client = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { global: { headers: { Authorization: authorization } } },
  );
  const { data: { user }, error } = await client.auth.getUser();
  return error || !user ? null : user.id;
};

export const gomboFetch = async (
  path: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> => {
  const publicKey = Deno.env.get('GOMBO_PUBLIC_KEY_SECRET');
  const privateKey = Deno.env.get('GOMBO_PRIVATE_KEY_SECRET');
  if (!publicKey || !privateKey) throw new Error('Missing GOMBO keys');

  const response = await fetch(`${GOMBO_BASE_URL}/${path.replace(/^\//, '')}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Public-Key': publicKey,
      'X-Private-Key': privateKey,
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let payload: Record<string, unknown> = {};
  try {
    const parsed: unknown = text ? JSON.parse(text) : null;
    if (parsed && typeof parsed === 'object') payload = parsed as Record<string, unknown>;
  } catch {
    payload = { rawText: text };
  }

  return { ...payload, _httpStatus: response.status, _httpOk: response.ok };
};

export const extractTransactionStatus = (payload: Record<string, unknown>): string => {
  const content = payload.content;
  if (content && typeof content === 'object') {
    return String((content as Record<string, unknown>).status || '').toLowerCase().trim();
  }
  const status = String(payload.status || '').toLowerCase().trim();
  return status === 'succes' ? '' : status;
};

export const isTransactionSuccess = (status: string): boolean => {
  const normalized = status.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return ['SUCCESS', 'COMPLETED', 'COMPLETE', 'SUCCESSFUL', 'APPROVED', 'VALIDATED', 'SUCCES']
    .some((value) => normalized.includes(value));
};

export const isTransactionFailure = (status: string): boolean => {
  const normalized = status.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return ['FAILED', 'FAILURE', 'CANCELLED', 'CANCELED', 'ECHOUA', 'ECHOUER', 'ECHOUE', 'ANNULE', 'ECHEC', 'REJECTED']
    .some((value) => normalized.includes(value));
};

export const isTransactionNotFound = (payload: Record<string, unknown>): boolean => {
  const message = String(payload.message || '').toLowerCase();
  const content = payload.content && typeof payload.content === 'object'
    ? payload.content as Record<string, unknown>
    : {};
  return message.includes('no transaction')
    || message.includes('not found')
    || message.includes('introuvable')
    || Number(payload._httpStatus || 0) === 404
    || Number(content.code || 0) === 404;
};
