const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";

const TOKEN_KEY = "ids_token";

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

// Called when the token is rejected, so the app can drop back to the login screen.
let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

async function request(path, options = {}) {
  const token = getToken();
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (res.status === 401) {
    setToken(null);
    onUnauthorized();
    throw new Error("unauthorized");
  }
  if (!res.ok) throw new Error(`${options.method || "GET"} ${path} failed: ${res.status}`);
  if (res.status === 204) return null;
  return res.json();
}

export async function login(username, password) {
  const res = await fetch(`${API_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error("Invalid username or password");
  const data = await res.json();
  setToken(data.token);
  return data;
}

export function logout() {
  setToken(null);
}

export const getZones = () => request("/api/zones");

export const getEvents = (params = {}) =>
  request(`/api/events?${new URLSearchParams(params)}`);

export const getSnapshots = (params = {}) =>
  request(`/api/events/snapshots?${new URLSearchParams(params)}`);

export const getEmployees = () => request("/api/employees");

export const createEmployee = (data) =>
  request("/api/employees", { method: "POST", body: JSON.stringify(data) });

export const updateEmployee = (id, data) =>
  request(`/api/employees/${id}`, { method: "PUT", body: JSON.stringify(data) });

export const deleteEmployee = (id) =>
  request(`/api/employees/${id}`, { method: "DELETE" });

export const getAlerts = (params = {}) =>
  request(`/api/alerts?${new URLSearchParams(params)}`);

export const ackAlert = (id) => request(`/api/alerts/${id}/ack`, { method: "POST" });

export const getSystem = () => request("/api/system");

export const setArmed = (armed) =>
  request("/api/system/arm", { method: "POST", body: JSON.stringify({ armed }) });

export const triggerSos = () => request("/api/system/sos", { method: "POST" });

export const setSchedule = (schedule) =>
  request("/api/system/schedule", { method: "PUT", body: JSON.stringify(schedule) });

// <img> can't send an Authorization header, so pass the token as a query param.
export function snapshotUrl(path) {
  const token = getToken();
  const sep = path.includes("?") ? "&" : "?";
  return `${API_URL}${path}${token ? `${sep}token=${encodeURIComponent(token)}` : ""}`;
}
