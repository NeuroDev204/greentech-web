import { query } from "./db.ts";

export type User = {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  isActive: boolean;
};

const COLS = "id::text AS id, username, email, password AS \"passwordHash\", is_active AS \"isActive\"";

// Looks up a user by email (case-insensitive); not found yields null.
export async function getUserByEmail(email: string): Promise<User | null> {
  const r = await query<User>(`SELECT ${COLS} FROM users WHERE email = $1`, [email.toLowerCase()]);
  return r.rows[0] ?? null;
}

// Looks up a user by id; a malformed or unknown id yields null.
export async function getUserById(id: string): Promise<User | null> {
  const r = await query<User>(`SELECT ${COLS} FROM users WHERE id::text = lower($1)`, [id]);
  return r.rows[0] ?? null;
}

// Inserts a user (email is lowercased) and returns the stored row.
export async function createUser(u: Omit<User, "id">): Promise<User> {
  const r = await query<User>(
    `INSERT INTO users (username, email, password, is_active) VALUES ($1, $2, $3, $4) RETURNING ${COLS}`,
    [u.username, u.email.toLowerCase(), u.passwordHash, u.isActive],
  );
  return r.rows[0];
}
