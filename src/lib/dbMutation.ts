/**
 * Helpers for verifying that Supabase update/delete operations actually
 * affected the intended database record(s).
 *
 * PostgREST returns `{ error: null, data: [] }` when 0 rows match a filter
 * (for example, a missing row or an RLS policy filtering the row out). Checking
 * only `error` allows the UI to report success while the database is unchanged.
 */

export interface DbMutationResponse<T = unknown> {
  data: T[] | T | null;
  error: { message: string; code?: string } | null;
}

export interface AssertMutationOptions {
  /** Minimum number of rows that must be affected (defaults to 1). */
  minRows?: number;
  /** Exact number of rows that must be affected (overrides minRows when set). */
  exactRows?: number;
}

export function assertDbMutation<T>(
  response: DbMutationResponse<T>,
  operation: 'update' | 'delete' | 'save',
  table: string,
  options: AssertMutationOptions = {}
): T[] {
  if (response.error) {
    console.error(
      `Database ${operation} on ${table} failed`,
      response.error.code || '',
      response.error.message
    );
    throw new Error(response.error.message || `Could not ${operation} ${table}.`);
  }

  const rows: T[] = Array.isArray(response.data)
    ? response.data
    : response.data !== null && response.data !== undefined
      ? [response.data]
      : [];

  const { exactRows, minRows = 1 } = options;

  if (exactRows !== undefined) {
    if (rows.length !== exactRows) {
      console.error(
        `Database ${operation} on ${table} affected ${rows.length} row(s), expected ${exactRows}.`
      );
      throw new Error(
        `Could not ${operation} ${table}: expected ${exactRows} matching record(s), found ${rows.length}.`
      );
    }
    return rows;
  }

  if (rows.length < minRows) {
    console.error(
      `Database ${operation} on ${table} affected ${rows.length} row(s), expected at least ${minRows}.`
    );
    throw new Error(`Could not ${operation} ${table}: no matching record was changed.`);
  }

  return rows;
}
