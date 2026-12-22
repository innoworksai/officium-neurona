import { count } from "drizzle-orm";
import { systemDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

/** Een verse installatie heeft nog geen gebruikers: dan opent /setup. */
export async function isNieuw(): Promise<boolean> {
  const [r] = await systemDb.select({ n: count() }).from(users);
  return Number(r?.n ?? 0) === 0;
}
