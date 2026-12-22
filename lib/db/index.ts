import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type postgres from "postgres";
import { verbind } from "./verbinding";
import * as schema from "./schema";

// Lazy singleton — survives Next.js dev hot-reload and avoids opening a
// connection at import time (so `next build` doesn't need a live database).
type DB = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __neuronaSql?: ReturnType<typeof postgres>;
  __neuronaDb?: DB;
};

function getDb(): DB {
  if (globalForDb.__neuronaDb) return globalForDb.__neuronaDb;
  const client = verbind(10);
  const db = drizzle(client, { schema });
  globalForDb.__neuronaSql = client;
  globalForDb.__neuronaDb = db;
  return db;
}

/**
 * System-scoped handle. Use ONLY for cross-tenant concerns: auth, tenant/user
 * creation, OAuth tables. Never use it to read or write `notes`/`folder_acls`
 * directly — go through `forTenant()` so the tenant filter can never be forgotten.
 */
export const systemDb = new Proxy({} as DB, {
  get(_t, prop) {
    const real = getDb() as unknown as Record<string | symbol, unknown>;
    const v = real[prop];
    return typeof v === "function" ? v.bind(real) : v;
  },
});

export type TenantDb = {
  readonly tenantId: string;
  readonly db: DB;
  /** Run work in a single transaction; the same tenantId is carried through. */
  tx<T>(fn: (ctx: TenantDb) => Promise<T>): Promise<T>;
};

/**
 * The tenancy choke-point. Every read/write of tenant data flows through a
 * `TenantDb` whose `tenantId` is baked in. The context-engine always filters on
 * `ctx.tenantId`; app-layer tenancy (bouwplan §0). RLS is the phase-2
 * defense-in-depth layer on top of this.
 */
export function forTenant(tenantId: string): TenantDb {
  const db = getDb();
  return makeTenantDb(tenantId, db);
}

function makeTenantDb(tenantId: string, db: DB): TenantDb {
  return {
    tenantId,
    db,
    async tx(fn) {
      return db.transaction((txdb) =>
        fn(makeTenantDb(tenantId, txdb as unknown as DB)),
      );
    },
  };
}

export { schema };
