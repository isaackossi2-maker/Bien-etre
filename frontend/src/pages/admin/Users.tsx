import { FormEvent, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { User } from "../../types";
import { formatDate } from "../../utils/date";

type RoleFilter = "ALL" | "ADMIN" | "USER";

interface PasswordResetRequest {
  id: string;
  createdAt: string;
  user: { id: string; name: string; email: string };
}

export default function AdminUsers() {
  const { t, i18n } = useTranslation();
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [resetRequests, setResetRequests] = useState<PasswordResetRequest[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"ADMIN" | "USER">("USER");
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
  const [resetPasswordUser, setResetPasswordUser] = useState<User | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState("");
  const [resetPasswordSaving, setResetPasswordSaving] = useState(false);
  const [resetPasswordError, setResetPasswordError] = useState<string | null>(null);

  function load() {
    api.get<User[]>("/users").then((res) => setUsers(res.data));
    api.get<PasswordResetRequest[]>("/users/password-reset-requests").then((res) => setResetRequests(res.data));
  }

  useEffect(load, []);

  async function handleIgnoreRequest(id: string) {
    await api.post(`/users/password-reset-requests/${id}/resolve`);
    setResetRequests((prev) => prev.filter((r) => r.id !== id));
  }

  async function handleDisableMfa(u: User) {
    if (!confirm(t("adminUsers.confirmDisableMfa", { name: u.name }))) return;
    await api.post(`/users/${u.id}/disable-mfa`);
    load();
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.post("/users", { name, email, password, role });
      setName("");
      setEmail("");
      setPassword("");
      setRole("USER");
      setShowForm(false);
      load();
    } catch (err: any) {
      setError(err.response?.data?.message ?? t("adminUsers.createError"));
    }
  }

  async function handleDelete(id: string) {
    if (id === currentUser?.id) return;
    if (!confirm(t("adminUsers.confirmDelete"))) return;
    await api.delete(`/users/${id}`);
    load();
  }

  async function handleRoleChange(u: User, newRole: "ADMIN" | "USER") {
    if (u.id === currentUser?.id) return;
    if (newRole === u.role) return;
    const verb = newRole === "ADMIN" ? t("adminUsers.promote") : t("adminUsers.demote");
    if (!confirm(t("adminUsers.confirmRoleChange", { verb, name: u.name }))) return;
    await api.put(`/users/${u.id}`, { role: newRole });
    load();
  }

  function startResetPassword(u: User) {
    setResetPasswordUser(u);
    setResetPasswordInput("");
    setResetPasswordError(null);
  }

  function cancelResetPassword() {
    setResetPasswordUser(null);
    setResetPasswordInput("");
    setResetPasswordError(null);
  }

  async function confirmResetPassword(e: FormEvent) {
    e.preventDefault();
    if (!resetPasswordUser) return;
    setResetPasswordSaving(true);
    setResetPasswordError(null);
    try {
      await api.put(`/users/${resetPasswordUser.id}`, { password: resetPasswordInput });
      setResetPasswordUser(null);
      setResetPasswordInput("");
      load();
    } catch (err: any) {
      setResetPasswordError(err.response?.data?.message ?? t("adminUsers.resetPasswordError"));
    } finally {
      setResetPasswordSaving(false);
    }
  }

  const filteredUsers = useMemo(
    () =>
      users.filter((u) => {
        if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
      }),
    [users, roleFilter, search]
  );

  return (
    <div>
      <div className="page-header">
        <h1>{t("adminUsers.title")}</h1>
        <button className="btn btn-primary" onClick={() => setShowForm((v) => !v)}>
          {showForm ? t("common.cancel") : t("adminUsers.newUser")}
        </button>
      </div>

      {resetRequests.length > 0 && (
        <div className="card" style={{ marginBottom: 20, background: "var(--surface-muted)" }}>
          <h3 style={{ marginTop: 0 }}>{t("adminUsers.resetRequestsTitle", { count: resetRequests.length })}</h3>
          {resetRequests.map((r) => {
            const matchingUser = users.find((u) => u.id === r.user.id);
            return (
              <div
                key={r.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "8px 0",
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <span>
                  {r.user.name} ({r.user.email})
                </span>
                <div className="list-actions">
                  <button
                    className="btn btn-primary"
                    onClick={() => matchingUser && startResetPassword(matchingUser)}
                    disabled={!matchingUser}
                  >
                    {t("adminUsers.resetPassword")}
                  </button>
                  <button className="btn btn-outline" onClick={() => handleIgnoreRequest(r.id)}>
                    {t("adminUsers.ignoreRequest")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showForm && (
        <div className="card" style={{ marginBottom: 20 }}>
          <form className="form-grid" onSubmit={handleCreate}>
            <label>
              {t("adminUsers.name")}
              <input value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
            <label>
              {t("adminUsers.email")}
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label>
              {t("adminUsers.password")}
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
            </label>
            <label>
              {t("adminUsers.role")}
              <select value={role} onChange={(e) => setRole(e.target.value as "ADMIN" | "USER")}>
                <option value="USER">{t("common.user")}</option>
                <option value="ADMIN">{t("common.administrator")}</option>
              </select>
            </label>
            {error && <span className="error-text">{error}</span>}
            <button className="btn btn-primary" type="submit">
              {t("common.create")}
            </button>
          </form>
        </div>
      )}

      <div className="inline-form" style={{ marginBottom: 16 }}>
        <input
          style={{ flex: 1, minWidth: 220 }}
          placeholder={t("adminUsers.searchPlaceholder")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}>
          <option value="ALL">{t("adminUsers.allRoles")}</option>
          <option value="ADMIN">{t("adminUsers.administrators")}</option>
          <option value="USER">{t("adminUsers.users")}</option>
        </select>
      </div>

      {filteredUsers.length === 0 ? (
        <p className="empty-state">{t("adminUsers.noMatch")}</p>
      ) : (
      <table>
        <thead>
          <tr>
            <th>{t("adminUsers.name")}</th>
            <th>{t("adminUsers.email")}</th>
            <th>{t("adminUsers.role")}</th>
            <th>{t("adminUsers.mfa")}</th>
            <th>{t("adminUsers.createdAt")}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {filteredUsers.map((u) => {
            const isSelf = u.id === currentUser?.id;
            return (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>
                  <select
                    value={u.role}
                    onChange={(e) => handleRoleChange(u, e.target.value as "ADMIN" | "USER")}
                    className={`badge ${u.role === "ADMIN" ? "badge-admin" : "badge-user"}`}
                    style={{ border: "none", cursor: isSelf ? "default" : "pointer" }}
                    disabled={isSelf}
                    title={isSelf ? t("adminUsers.cannotChangeSelf") : undefined}
                  >
                    <option value="USER">{t("common.user")}</option>
                    <option value="ADMIN">{t("common.admin")}</option>
                  </select>
                </td>
                <td>
                  <span className={`badge ${u.mfaEnabled ? "badge-user" : "badge-admin"}`}>
                    {u.mfaEnabled ? t("adminUsers.mfaEnabled") : t("adminUsers.mfaDisabled")}
                  </span>
                </td>
                <td>{u.createdAt ? formatDate(u.createdAt, i18n.language) : t("common.none")}</td>
                <td className="list-actions">
                  <button className="btn btn-outline" onClick={() => startResetPassword(u)}>
                    {t("adminUsers.resetPassword")}
                  </button>
                  {u.mfaEnabled && (
                    <button className="btn btn-outline" onClick={() => handleDisableMfa(u)}>
                      {t("adminUsers.disableMfa")}
                    </button>
                  )}
                  <button
                    className="btn btn-danger"
                    onClick={() => handleDelete(u.id)}
                    disabled={isSelf}
                    title={isSelf ? t("adminUsers.cannotDeleteSelf") : undefined}
                  >
                    {t("common.delete")}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      )}

      {resetPasswordUser && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "var(--overlay-bg)",
            zIndex: 3000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <form className="card form-grid" style={{ width: "min(360px, 100%)" }} onSubmit={confirmResetPassword}>
            <h3 style={{ margin: 0 }}>{t("adminUsers.resetPasswordTitle", { name: resetPasswordUser.name })}</h3>
            <label>
              {t("adminUsers.newPassword")}
              <input
                type="password"
                autoFocus
                value={resetPasswordInput}
                onChange={(e) => setResetPasswordInput(e.target.value)}
                required
                minLength={6}
              />
            </label>
            {resetPasswordError && <span className="error-text">{resetPasswordError}</span>}
            <div className="list-actions">
              <button className="btn btn-primary" type="submit" disabled={resetPasswordSaving}>
                {resetPasswordSaving ? t("common.saving") : t("common.save")}
              </button>
              <button className="btn btn-outline" type="button" onClick={cancelResetPassword} disabled={resetPasswordSaving}>
                {t("common.cancel")}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
