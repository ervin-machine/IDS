// Seed or reset a dashboard admin user and print a ready-to-use JWT.
//
//   node scripts/seed-admin.js [username] [password]
//
// - username defaults to ADMIN_USERNAME (or "admin")
// - password, if omitted, is generated randomly and printed once
//
// The printed token is signed with JWT_SECRET from backend/.env, so it is valid
// against the running backend ONLY if that backend uses the same JWT_SECRET.
import "dotenv/config";
import crypto from "node:crypto";
import { initDb, upsertUser } from "../src/db.js";
import { hashPassword, issueToken } from "../src/auth.js";

function randomPassword(bytes = 12) {
  // url-safe, no ambiguous +/= characters
  return crypto.randomBytes(bytes).toString("base64url");
}

async function main() {
  const [, , argUser, argPass] = process.argv;
  const username = argUser || process.env.ADMIN_USERNAME || "admin";
  const password = argPass || randomPassword();
  const generated = !argPass;

  await initDb();
  const user = await upsertUser({
    username,
    passwordHash: await hashPassword(password),
    role: "admin",
  });
  const token = issueToken(username, user.role);

  console.log("\n  Admin user seeded / reset in SQL Server\n");
  console.log("  ----------------------------------------");
  console.log(`  Username : ${username}`);
  console.log(`  Password : ${password}${generated ? "   (generated — copy it now, it is not stored in plaintext)" : ""}`);
  console.log(`  Role     : ${user.role}`);
  console.log("  ----------------------------------------\n");
  console.log("  JWT (Authorization: Bearer <token>):\n");
  console.log(`  ${token}\n`);
  if (!process.env.JWT_SECRET) {
    console.log("  NOTE: JWT_SECRET is not set in backend/.env, so a random one was used.");
    console.log("        This token will NOT be accepted by the backend. Set JWT_SECRET and re-run.\n");
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("[seed-admin] failed:", err);
  process.exit(1);
});
