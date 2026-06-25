import bcrypt from "bcryptjs";
import { pool } from "@/config/db";
import { logger } from "@/utils/logger";

function getArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match?.slice(prefix.length);
}

async function main(): Promise<void> {
  const email = getArg("email");
  const password = getArg("password");
  const name = getArg("name") ?? "Admin";

  if (!email || !password) {
    console.error(
      'Usage: npm run seed:admin -- --email="admin@nocil.com" --password="ChangeMe123!" --name="Admin"',
    );
    process.exit(1);
  }

  if (password.length < 8) {
    console.error("Password must be at least 8 characters.");
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const result = await pool.query(
    `INSERT INTO admin_users (email, password_hash, name)
     VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, name = EXCLUDED.name
     RETURNING id, email, name`,
    [email.toLowerCase().trim(), passwordHash, name],
  );

  logger.info({ admin: result.rows[0] }, "Admin user upserted.");
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
