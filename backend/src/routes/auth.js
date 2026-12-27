import { Router } from "express";
import { verifyCredentials, issueToken } from "../auth.js";
import { getUserByUsername } from "../db.js";

export const authRouter = Router();

authRouter.post("/login", async (req, res) => {
  const { username, password } = req.body ?? {};
  if (!(await verifyCredentials(username, password))) {
    return res.status(401).json({ error: "invalid credentials" });
  }
  const user = await getUserByUsername(username);
  res.json({ token: issueToken(username, user?.role), username, role: user?.role });
});
