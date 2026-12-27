import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { countUsers, getUserByUsername, upsertUser } from "./db.js";

// Auth is DB-backed: users live in the SQL Server `users` table with a bcrypt
// password hash (never the plaintext). The env vars below are only used to
// *seed* the first admin on an empty database (and by scripts/seed-admin.js):
//   ADMIN_USERNAME (default "admin")
//   ADMIN_PASSWORD (default "changeme" with a warning — change it!)
//   JWT_SECRET     (required for stable tokens — a random one is used otherwise)
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "changeme";
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");
const TOKEN_TTL = process.env.JWT_TTL || "12h";
const BCRYPT_ROUNDS = 10;

// A fixed throwaway hash compared against when the username doesn't exist, so a
// missing user takes the same time as a wrong password (no account enumeration).
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

if (!process.env.JWT_SECRET) {
  console.warn("[auth] JWT_SECRET not set — using a random secret (tokens won't survive a restart).");
}

export function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

// Verify a login against the users table. Async (DB + bcrypt).
export async function verifyCredentials(username, password) {
  if (typeof username !== "string" || typeof password !== "string") return false;
  const user = await getUserByUsername(username);
  // Always run a compare to keep the timing uniform whether or not the user exists.
  const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  return Boolean(user) && ok;
}

export function issueToken(username, role = "admin") {
  return jwt.sign({ sub: username, role }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

// Seed the first admin from env if the users table is empty. Called once at
// startup (after initDb) so a fresh database still has a working login.
export async function ensureAdminSeeded() {
  if ((await countUsers()) > 0) return;
  if (!process.env.ADMIN_PASSWORD) {
    console.warn('[auth] seeding admin with default password "changeme" — set ADMIN_PASSWORD in backend/.env and reset it!');
  }
  await upsertUser({
    username: ADMIN_USERNAME,
    passwordHash: await hashPassword(ADMIN_PASSWORD),
    role: "admin",
  });
  console.log(`[auth] seeded initial admin user "${ADMIN_USERNAME}"`);
}

// Express middleware: require a valid Bearer token.
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  const payload = token && verifyToken(token);
  if (!payload) return res.status(401).json({ error: "authentication required" });
  req.user = payload;
  next();
}

// Like requireAuth but also accepts ?token= — for <img>/static requests that
// can't set an Authorization header.
export function requireAuthFlexible(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : req.query.token;
  if (!verifyToken(token)) return res.status(401).json({ error: "authentication required" });
  next();
}
