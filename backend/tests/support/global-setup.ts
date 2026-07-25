import pg from "pg";
import { migrate } from "../../src/db/migrate.ts";
import { createPool, type Queryable } from "../../src/db/pool.ts";

export const TEMPLATE_DATABASE = "langturbo_test_template";

export function adminUrl(): string {
  return process.env.TEST_DATABASE_URL ?? "postgres://langturbo:langturbo@localhost:6543/langturbo";
}

export function databaseUrl(name: string): string {
  const url = new URL(adminUrl());
  url.pathname = `/${name}`;
  return url.toString();
}

/**
 * Builds one fully-migrated template database. Each test file then clones it
 * with `CREATE DATABASE ... TEMPLATE`, which is far cheaper than re-running
 * migrations per file and keeps files isolated from each other.
 */
export default async function globalSetup(): Promise<void> {
  const admin = await connectAdmin();
  try {
    await dropDatabase(admin, TEMPLATE_DATABASE);
    await admin.query(`CREATE DATABASE ${quoteIdent(TEMPLATE_DATABASE)}`);
  } finally {
    await admin.end();
  }

  const db = createPool(databaseUrl(TEMPLATE_DATABASE));
  try {
    await db.query("CREATE EXTENSION IF NOT EXISTS pgroonga");
    await migrate(db);
  } finally {
    await db.end();
  }
}

async function connectAdmin(): Promise<pg.Client> {
  const url = adminUrl();
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5_000 });
  try {
    await client.connect();
  } catch (error) {
    throw new Error(
      `Cannot reach Postgres at ${url}. Tests need the PGroonga image running — ` +
        `start it with \`npm run db:up\` in backend/. (${(error as Error).message})`,
    );
  }
  const { rows } = await client.query<{ available: boolean }>(
    "SELECT count(*) > 0 AS available FROM pg_available_extensions WHERE name = 'pgroonga'",
  );
  if (!rows[0]?.available) {
    await client.end();
    throw new Error(
      `Postgres at ${url} does not offer the pgroonga extension. Tests must run against ` +
        `the groonga/pgroonga image (ADR-0007), not a plain Postgres.`,
    );
  }
  return client;
}

export async function dropDatabase(admin: Queryable, name: string): Promise<void> {
  await admin.query(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
    [name],
  );
  await admin.query(`DROP DATABASE IF EXISTS ${quoteIdent(name)}`);
}

export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

