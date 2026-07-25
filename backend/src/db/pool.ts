import pg from "pg";

export type Database = pg.Pool;

/**
 * Anything that runs a query — a pool, a single client, or a client inside a
 * transaction. Code that doesn't care which should take this.
 */
export type Queryable = Pick<pg.Pool, "query"> | Pick<pg.Client, "query">;

// Postgres `numeric` arrives as a string by default so no precision is lost.
// Popularity is a percentile we compare and order by, and it is small enough
// that a float is lossless, so parse it as a number.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value) => Number(value));

export function createPool(connectionString: string): Database {
  return new pg.Pool({ connectionString, max: 10 });
}
