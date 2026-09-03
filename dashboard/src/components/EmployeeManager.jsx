import { useEffect, useState } from "react";
import {
  getEmployees,
  createEmployee,
  updateEmployee,
  deleteEmployee,
} from "../api/client.js";

const emptyForm = { id: null, uid: "", name: "" };

export default function EmployeeManager() {
  const [employees, setEmployees] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState(null);

  const refresh = () => getEmployees().then(setEmployees).catch(() => {});

  useEffect(() => {
    refresh();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    try {
      if (form.id) {
        await updateEmployee(form.id, { uid: form.uid, name: form.name });
      } else {
        await createEmployee({ uid: form.uid, name: form.name });
      }
      setForm(emptyForm);
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(id) {
    await deleteEmployee(id);
    refresh();
  }

  return (
    <div>
      <form className="employee-form" onSubmit={handleSubmit}>
        <input
          placeholder="RFID UID (e.g. 04A3B2C1)"
          value={form.uid}
          onChange={(e) => setForm({ ...form, uid: e.target.value })}
          required
        />
        <input
          placeholder="Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
        />
        <button type="submit">{form.id ? "Update" : "Add"}</button>
        {form.id && (
          <button type="button" onClick={() => setForm(emptyForm)}>
            Cancel
          </button>
        )}
      </form>
      {error && <p className="error">{error}</p>}

      <table className="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>UID</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {employees.map((emp) => (
            <tr key={emp.id}>
              <td>{emp.name}</td>
              <td>{emp.uid}</td>
              <td>
                <button onClick={() => setForm(emp)}>Edit</button>
                <button onClick={() => handleDelete(emp.id)}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
