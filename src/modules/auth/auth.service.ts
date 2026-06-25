import bcrypt from "bcryptjs";
import { pool } from "@/config/db";
import { AppError } from "@/utils/AppError";
import { signAdminToken } from "@/utils/jwt";
import type { AdminProfile, AdminUser, LoginResult } from "@/modules/auth/auth.types";

async function findAdminByEmail(email: string): Promise<AdminUser | null> {
  const result = await pool.query<{
    id: string;
    email: string;
    password_hash: string;
    name: string;
  }>("SELECT id, email, password_hash, name FROM admin_users WHERE email = $1", [email]);

  const row = result.rows[0];
  if (!row) return null;

  return { id: row.id, email: row.email, passwordHash: row.password_hash, name: row.name };
}

export async function login(email: string, password: string): Promise<LoginResult> {
  const admin = await findAdminByEmail(email.toLowerCase().trim());
  if (!admin) {
    throw new AppError("Invalid email or password", 401);
  }

  const passwordMatches = await bcrypt.compare(password, admin.passwordHash);
  if (!passwordMatches) {
    throw new AppError("Invalid email or password", 401);
  }

  const token = signAdminToken({ sub: admin.id, email: admin.email });

  return {
    token,
    admin: { id: admin.id, email: admin.email, name: admin.name },
  };
}

export async function getAdminProfile(adminId: string): Promise<AdminProfile> {
  const result = await pool.query<AdminProfile>(
    "SELECT id, email, name FROM admin_users WHERE id = $1",
    [adminId],
  );

  const row = result.rows[0];
  if (!row) {
    throw new AppError("Admin not found", 404);
  }

  return row;
}
