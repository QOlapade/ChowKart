import { handleDeleteAccount } from '../../server/account.js';
import { corsHeadersFor } from '../../server/cors.js';

// Vercel Function: POST /api/account/delete

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function OPTIONS(request: Request): Promise<Response> {
  const cors = corsHeadersFor(request.headers.get('origin'), 'POST, OPTIONS');
  return new Response(null, { status: 204, headers: { ...NO_STORE, ...cors } });
}

export async function POST(request: Request): Promise<Response> {
  const cors = corsHeadersFor(request.headers.get('origin'), 'POST, OPTIONS');
  const result = await handleDeleteAccount({
    authorization: request.headers.get('authorization'),
  });

  return Response.json(result.json, {
    status: result.status,
    headers: { ...NO_STORE, ...cors },
  });
}
