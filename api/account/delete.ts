import { handleDeleteAccount } from '../../server/account.js';

// Vercel Function: POST /api/account/delete

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(request: Request): Promise<Response> {
  const result = await handleDeleteAccount({
    authorization: request.headers.get('authorization'),
  });

  return Response.json(result.json, {
    status: result.status,
    headers: NO_STORE,
  });
}
