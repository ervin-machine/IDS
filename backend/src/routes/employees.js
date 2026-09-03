import { Router } from "express";
import {
  listEmployees,
  createEmployee,
  updateEmployee,
  deleteEmployee,
} from "../db.js";

export const employeesRouter = Router();

employeesRouter.get("/", (req, res) => {
  res.json(listEmployees());
});

employeesRouter.post("/", (req, res) => {
  const { uid, name } = req.body;
  if (!uid || !name) return res.status(400).json({ error: "uid and name are required" });
  try {
    res.status(201).json(createEmployee({ uid: uid.toUpperCase(), name }));
  } catch (err) {
    res.status(409).json({ error: "uid already registered" });
  }
});

employeesRouter.put("/:id", (req, res) => {
  const { uid, name } = req.body;
  if (!uid || !name) return res.status(400).json({ error: "uid and name are required" });
  res.json(updateEmployee(Number(req.params.id), { uid: uid.toUpperCase(), name }));
});

employeesRouter.delete("/:id", (req, res) => {
  deleteEmployee(Number(req.params.id));
  res.status(204).end();
});
