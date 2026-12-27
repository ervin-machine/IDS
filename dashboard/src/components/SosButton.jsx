import { useState } from "react";
import { triggerSos } from "../api/client.js";

export default function SosButton() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  async function handleClick() {
    setBusy(true);
    setStatus(null);
    try {
      await triggerSos();
      setStatus({ ok: true, text: "SOS sent" });
    } catch {
      setStatus({ ok: false, text: "SOS failed, buzzer not triggered" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="sos-btn"
        onClick={handleClick}
        disabled={busy}
        title="Sound the buzzer in all zones"
      >
        SOS
      </button>
      <span role="status" className={`sos-status ${status && !status.ok ? "error" : ""}`}>
        {status?.text}
      </span>
    </>
  );
}
