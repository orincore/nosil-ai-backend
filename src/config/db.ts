import { Pool } from "pg";
import { env } from "@/config/env";

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  // DATABASE_URL always points at Supabase's managed Postgres (never localhost),
  // which requires SSL.
  ssl: { rejectUnauthorized: false },
});

pool.on("error", (err) => {
  console.error("Unexpected error on idle Postgres client", err);
});
