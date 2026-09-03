const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";

async function request(path, options) {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) throw new Error(`${options?.method || "GET"} ${path} failed: ${res.status}`);
  if (res.status === 204) return null;
  return res.json();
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

export function snapshotUrl(path) {
  return `${API_URL}${path}`;
}
