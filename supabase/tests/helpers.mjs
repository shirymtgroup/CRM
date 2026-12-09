// Builds a throwaway in-process Postgres with the Supabase stand-ins and every migration applied.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(here, '..', 'migrations');

export async function createDatabase() {
  const db = new PGlite();
  await db.exec(readFileSync(path.join(here, 'stub_auth.sql'), 'utf8'));
  for (const file of readdirSync(migrationsDir).sort()) {
    await db.exec(readFileSync(path.join(migrationsDir, file), 'utf8'));
  }
  return db;
}

/** Adds a person to the allow-list and signs them in for the first time; returns their user id. */
export async function addMember(db, email, displayName = email) {
  await db.query('insert into public.profiles (email, display_name) values ($1, $2)', [email, displayName]);
  const { rows } = await db.query('insert into auth.users (email) values ($1) returning id', [email]);
  return rows[0].id;
}

/**
 * Runs `work` the way a request arrives from the API: as role `authenticated` (or `anon`) with the given token claims.
 * `claims = null` is a signed-out request.
 */
export async function asRequest(db, claims, work) {
  await db.query("select set_config('request.jwt.claims', $1, false)", [claims ? JSON.stringify(claims) : '']);
  await db.exec(`set role ${claims ? 'authenticated' : 'anon'}`);
  try {
    return await work(db);
  } finally {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claims', '', false)");
  }
}

export const person = (id) => ({ sub: id, role: 'authenticated' });
export const agent = (id) => ({ sub: id, role: 'authenticated', client_id: 'test-mcp-client' });
