import { handleChowiePlan, MAX_CHOWIE_PLAN_BODY_BYTES } from '../../server/chowiePlan.js';
import { extractClientIp } from '../../server/chowieSecurity.js';
import { corsHeadersFor } from '../../server/cors.js';

// Vercel Function: POST /api/chowie/plan

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function OPTIONS(request: Request): Promise<Response> {
  const cors = corsHeadersFor(request.headers.get('origin'), 'POST, OPTIONS');
  return new Response(null, { status: 204, headers: { ...NO_STORE, ...cors } });
}

export async function POST(request: Request): Promise<Response> {
  const cors = corsHeadersFor(request.headers.get('origin'), 'POST, OPTIONS');
  const baseHeaders = { ...NO_STORE, ...cors };

  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return Response.json(
      { error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Content-Type must be application/json.' },
      { status: 415, headers: baseHeaders }
    );
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_CHOWIE_PLAN_BODY_BYTES) {
    return Response.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'Request payload is too large.' },
      { status: 413, headers: baseHeaders }
    );
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return Response.json(
      { error: 'INVALID_REQUEST', message: 'Could not read request body.' },
      { status: 400, headers: baseHeaders }
    );
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_CHOWIE_PLAN_BODY_BYTES) {
    return Response.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'Request payload is too large.' },
      { status: 413, headers: baseHeaders }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return Response.json(
      { error: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
      { status: 400, headers: baseHeaders }
    );
  }

  const ip = extractClientIp((name) => request.headers.get(name));
  const result = await handleChowiePlan({
    authorization: request.headers.get('authorization'),
    ip,
    body,
  });

  return Response.json(result.json, {
    status: result.status,
    headers: { ...baseHeaders, ...(result.headers || {}) },
  });
}
