import dotenv from 'dotenv';

/**
 * Loads `.env.local` and `.env` (matching Vite's precedence) as a dedicated
 * first-imported ESM module so environment variables (such as CHOWIE_* rate
 * limits and SUPABASE_*) are populated BEFORE sibling server modules are
 * evaluated.
 */
dotenv.config({ path: ['.env.local', '.env'], quiet: true });
