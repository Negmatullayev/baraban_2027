import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { config } from "./config.ts";

let pool: Pool;

if (config.databaseUrl) {
  pool = new Pool({ connectionString: config.databaseUrl });
} else if (process.env.NODE_ENV !== "production") {
  const { newDb } = await import("pg-mem");
  const memoryDb = newDb({ autoCreateForeignKeyIndices: true });
  const adapter = memoryDb.adapters.createPg();
  pool = new adapter.Pool();
  console.warn("DATABASE_URL yo'q: faqat development uchun vaqtinchalik xotira bazasi ishlatilmoqda. Server qayta ishga tushganda ma'lumotlar o'chadi.");
} else {
  throw new Error("DATABASE_URL is required in production. Set it in the server environment.");
}

export const db = pool;

export async function initializeDatabase(): Promise<void> {
  const schema = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
  await db.query(schema);
}
