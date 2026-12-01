import { chowieHealth } from '../server/chowie.js';

// Vercel Function: GET /api/health
export function GET(): Response {
  return Response.json(chowieHealth());
}
