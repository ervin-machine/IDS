import { Router } from "express";
import {
  listEmployees,
  createEmployee,
  updateEmployee,
  deleteEmployee,
} from "../db.js";

export const employeesRouter = Router();

employeesRouter.get("/", async (req, res) => {
  res.json(await listEmployees());
});

employeesRouter.post("/", async (req, res) => {
  const { uid, name } = req.body;
  if (!uid || !name) return res.status(400).json({ error: "uid and name are required" });
  try {
    res.status(201).json(await createEmployee({ uid: uid.toUpperCase(), name }));
  } catch (err) {
    res.status(409).json({ error: "uid already registered" });
  }
});

employeesRouter.put("/:id", async (req, res) => {
  const { uid, name } = req.body;
  if (!uid || !name) return res.status(400).json({ error: "uid and name are required" });
  res.json(await updateEmployee(Number(req.params.id), { uid: uid.toUpperCase(), name }));
});

employeesRouter.delete("/:id", async (req, res) => {
  await deleteEmployee(Number(req.params.id));
  res.status(204).end();
});
