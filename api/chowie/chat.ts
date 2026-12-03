import { handleChowieChat } from '../../server/chowie.js';
import { extractClientIp, MAX_CHOWIE_BODY_BYTES } from '../../server/chowieSecurity.js';

// Vercel Function: POST /api/chowie/chat

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(request: Request): Promise<Response> {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return Response.json(
      { error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Content-Type must be application/json.' },
      { status: 415, headers: NO_STORE }
    );
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_CHOWIE_BODY_BYTES) {
    return Response.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'Request payload is too large.' },
      { status: 413, headers: NO_STORE }
    );
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return Response.json(
      { error: 'INVALID_REQUEST', message: 'Could not read request body.' },
      { status: 400, headers: NO_STORE }
    );
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_CHOWIE_BODY_BYTES) {
    return Response.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'Request payload is too large.' },
      { status: 413, headers: NO_STORE }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return Response.json(
      { error: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
      { status: 400, headers: NO_STORE }
    );
  }

  const ip = extractClientIp((name) => request.headers.get(name));
  const result = await handleChowieChat({
    authorization: request.headers.get('authorization'),
    ip,
    body,
  });

  return Response.json(result.json, {
    status: result.status,
    headers: { ...NO_STORE, ...(result.headers || {}) },
  });
}
