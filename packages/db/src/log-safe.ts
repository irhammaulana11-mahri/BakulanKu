/**
 * A database error carries the values of the query: Drizzle puts them in the message, and
 * PostgreSQL repeats them in `detail`. Keep the SQL text (placeholders only), the codes and the
 * call stack; drop everything that can hold data.
 */
export function loggableError(error: unknown): unknown {
  const { query, cause } = error as { query?: unknown; cause?: Record<string, unknown> };
  const pg = (cause ?? error) as Record<string, unknown>;
  const isDatabaseError = typeof query === 'string' || typeof pg.severity === 'string'
    || (typeof pg.code === 'string' && pg.code.length === 5);
  if (!isDatabaseError) return error;
  const stack = (error as Error).stack ?? '';
  return {
    type: 'DatabaseError', code: pg.code, constraint: pg.constraint, table: pg.table, query,
    stack: stack.split('\n').filter((line) => /^\s+at /.test(line)).join('\n'),
  };
}
