import { handleChowieChat } from '../../server/chowie.js';

// Vercel Function: POST /api/chowie/chat

export async function POST(request: Request): Promise<Response> {
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const result = await handleChowieChat({
    authorization: request.headers.get('authorization'),
    ip: forwarded.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown',
    body,
  });
  return Response.json(result.json, { status: result.status });
}
