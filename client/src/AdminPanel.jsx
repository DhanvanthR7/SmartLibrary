import React, { useEffect, useState } from "react";

const API = import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "smartlib_access_token";

async function adminRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = window.sessionStorage.getItem(TOKEN_KEY);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(`${API}${path}`, { ...options, headers, credentials: "omit" });
}

async function readJson(response) {
  try { return await response.json(); } catch { return {}; }
}

export default function AdminPanel() {
  const [users, setUsers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [students, setStudents] = useState([]);
  const [studentTotal, setStudentTotal] = useState(0);
  const [studentSearch, setStudentSearch] = useState("");
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadStudents({ append = false, search = studentSearch, clearError = true } = {}) {
    setStudentsLoading(true);
    if (clearError) setError("");
    try {
      const offset = append ? students.length : 0;
      const params = new URLSearchParams({ limit: "50", offset: String(offset) });
      if (search.trim()) params.set("search", search.trim());
      const response = await adminRequest(`/admin/students?${params.toString()}`);
      const data = await readJson(response);
      if (!response.ok || !data.success) throw new Error(data.message || "Could not load student accounts.");
      setStudents(current => append ? [...current, ...(data.students || [])] : (data.students || []));
      setStudentTotal(Number(data.total || 0));
    } catch (reason) {
      setError(reason.message);
    } finally {
      setStudentsLoading(false);
    }
  }

  async function load() {
    try {
      const [userResponse, inviteResponse] = await Promise.all([
        adminRequest("/admin/users"),
        adminRequest("/admin/invitations")
      ]);
      const [userData, inviteData] = await Promise.all([readJson(userResponse), readJson(inviteResponse)]);
      if (!userResponse.ok || !userData.success) throw new Error(userData.message || "Could not load accounts.");
      setUsers(userData.users || []);
      if (inviteResponse.ok && inviteData.success) {
        setInvitations(inviteData.invitations || []);
      } else {
        setError(inviteData.message || "Could not load invitations.");
      }
      setClock(Date.now());
      if (inviteResponse.ok && inviteData.success) setError("");
      await loadStudents({ search: studentSearch, clearError: false });
    } catch (reason) { setError(reason.message); }
  }

  useEffect(() => { void Promise.resolve().then(load); }, []);

  async function invite(event) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await adminRequest("/admin/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const data = await readJson(response);
      if (!response.ok || !data.success) throw new Error(data.message || "Could not send invitation.");
      setMessage(data.message);
      setEmail("");
      await load();
    } catch (reason) { setError(reason.message); }
    finally { setBusy(false); }
  }

  async function updateUser(user) {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await adminRequest(`/admin/users/${user.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !user.is_active })
      });
      const data = await readJson(response);
      if (!response.ok || !data.success) throw new Error(data.message || "Could not update account.");
      setMessage(data.message);
      await load();
    } catch (reason) { setError(reason.message); }
    finally { setBusy(false); }
  }

  async function revoke(invitation) {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await adminRequest(`/admin/invitations/${invitation.id}`, { method: "DELETE" });
      const data = await readJson(response);
      if (!response.ok || !data.success) throw new Error(data.message || "Could not revoke invitation.");
      setMessage(data.message);
      await load();
    } catch (reason) { setError(reason.message); }
    finally { setBusy(false); }
  }

  return (
    <section className="admin-panel" id="admin-accounts" aria-labelledby="admin-accounts-title">
      <div className="catalogue-heading">
        <div><p className="welcome">SUPER-ADMIN</p><h2 id="admin-accounts-title">Staff and invitations</h2><p className="muted">Issue a private, single-use invitation tied to a staff email.</p></div>
        <button className="refresh-btn" type="button" onClick={load}>Refresh</button>
      </div>
      {message && <p className="request-success" role="status">{message}</p>}
      {error && <p className="request-error" role="alert">{error}</p>}
      <form className="admin-invite-form" onSubmit={invite}>
        <label htmlFor="librarian-invite-email">Invite librarian by email</label>
        <input id="librarian-invite-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={255} placeholder="staff@example.edu" />
        <button className="auth-button" type="submit" disabled={busy}>{busy ? "Sending…" : "Send invitation"}</button>
      </form>

      <h3>Staff accounts</h3>
      {users.length ? <div className="admin-list">{users.map(user => <article key={user.id}>
        <div><strong>{user.full_name}</strong><small>{user.email} · {user.role} · {user.is_verified ? "verified" : "awaiting verification"}</small></div>
        {user.role === "librarian" && <button className={user.is_active ? "payment-reject" : "approve-request-btn"} type="button" onClick={() => updateUser(user)} disabled={busy}>{user.is_active ? "Disable" : "Enable"}</button>}
        {user.role !== "librarian" && <span className="book-category">Protected admin account</span>}
      </article>)}</div> : <p>No staff accounts yet.</p>}

      <div className="admin-student-heading">
        <div><h3>Student accounts</h3><p className="muted">Registered student names, emails, and verification status.</p></div>
        <span>{students.length} of {studentTotal}</span>
      </div>
      <form className="admin-student-search" onSubmit={event => { event.preventDefault(); void loadStudents({ search: studentSearch }); }}>
        <label htmlFor="admin-student-search">Search by student name or email</label>
        <div><input id="admin-student-search" type="search" value={studentSearch} onChange={event => setStudentSearch(event.target.value)} maxLength={120} placeholder="Search student accounts" /><button className="button button-outline" type="submit" disabled={studentsLoading}>Search</button></div>
      </form>
      {studentsLoading ? <p>Loading student accounts…</p> : students.length ? <div className="admin-list">{students.map(student => <article key={student.id}>
        <div><strong>{student.full_name}</strong><small>{student.email} · {student.is_verified ? "verified" : "awaiting email verification"} · {student.is_active ? "active" : "inactive"} · joined {new Date(student.created_at).toLocaleDateString("en-IN")}</small></div>
      </article>)}</div> : <p>No student accounts found.</p>}
      {students.length < studentTotal && <button className="refresh-btn" type="button" onClick={() => void loadStudents({ append: true })} disabled={studentsLoading}>Load more students</button>}

      <h3>Recent invitations</h3>
      {invitations.length ? <div className="admin-list">{invitations.map(invitation => {
        const status = invitation.revoked_at ? "Revoked" : invitation.used_at ? "Used" : new Date(invitation.expires_at).getTime() <= clock ? "Expired" : "Pending";
        return <article key={invitation.id}>
          <div><strong>{invitation.email}</strong><small>{status} · expires {new Date(invitation.expires_at).toLocaleDateString("en-IN")}</small></div>
          {status === "Pending" && <button className="payment-reject" type="button" onClick={() => revoke(invitation)} disabled={busy}>Revoke</button>}
        </article>;
      })}</div> : <p>No invitations issued.</p>}
    </section>
  );
}
