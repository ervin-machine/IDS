import { Router } from "express";
import { getState, setArmed, setSchedule } from "../systemState.js";
import { soundSos } from "../mqttSubscriber.js";

export const systemRouter = Router();

systemRouter.get("/", (req, res) => {
  res.json(getState());
});

systemRouter.post("/arm", async (req, res) => {
  const { armed } = req.body ?? {};
  res.json(await setArmed(armed, `user:${req.user?.sub ?? "?"}`));
});

systemRouter.post("/sos", async (req, res) => {
  try {
    const zones = await soundSos();
    if (!zones) return res.status(503).json({ error: "MQTT broker not connected" });
    res.json({ zones });
  } catch (err) {
    res.status(500).json({ error: "SOS failed" });
  }
});

systemRouter.put("/schedule", async (req, res) => {
  const { enabled, armHour, armMinute, disarmHour, disarmMinute } = req.body ?? {};
  res.json(
    await setSchedule({
      enabled: Boolean(enabled),
      armHour: Number(armHour),
      armMinute: Number(armMinute),
      disarmHour: Number(disarmHour),
      disarmMinute: Number(disarmMinute),
    })
  );
});
