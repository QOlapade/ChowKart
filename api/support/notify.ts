import { corsHeadersFor } from '../../server/cors.js';
import {
  extractClientIp,
  handleSupportNotify,
  MAX_SUPPORT_NOTIFY_BODY_BYTES,
} from '../../server/supportNotify.js';

// Vercel Function: POST /api/support/notify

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
      { error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Content-Type must be application/json.', notified: false },
      { status: 415, headers: baseHeaders }
    );
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_SUPPORT_NOTIFY_BODY_BYTES) {
    return Response.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'Request payload is too large.', notified: false },
      { status: 413, headers: baseHeaders }
    );
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return Response.json(
      { error: 'INVALID_REQUEST', message: 'Could not read request body.', notified: false },
      { status: 400, headers: baseHeaders }
    );
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_SUPPORT_NOTIFY_BODY_BYTES) {
    return Response.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'Request payload is too large.', notified: false },
      { status: 413, headers: baseHeaders }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return Response.json(
      { error: 'INVALID_JSON', message: 'Request body must be valid JSON.', notified: false },
      { status: 400, headers: baseHeaders }
    );
  }

  const ip = extractClientIp((name) => request.headers.get(name));
  const result = await handleSupportNotify({ ip, body });
  return Response.json(result.json, { status: result.status, headers: baseHeaders });
}
