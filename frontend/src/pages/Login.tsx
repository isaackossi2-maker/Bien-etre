import { FormEvent, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/AuthContext";
import { api } from "../api/client";

export default function Login() {
  const { t } = useTranslation();
  const { user, login, completeMfaLogin } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Une fois mfaToken obtenu, l'écran bascule sur la saisie du code : le mot de passe a déjà été
  // vérifié à ce stade, mfaToken (court, 5 min) est la seule preuve de cette première étape.
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaLoading, setMfaLoading] = useState(false);

  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [forgotLoading, setForgotLoading] = useState(false);

  if (user) {
    return <Navigate to={user.role === "ADMIN" ? "/admin" : "/app"} replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await login(email, password);
      if (result.mfaRequired) {
        setMfaToken(result.mfaToken);
      } else {
        navigate(result.user.role === "ADMIN" ? "/admin" : "/app");
      }
    } catch {
      setError(t("login.error"));
    } finally {
      setLoading(false);
    }
  }

  async function handleMfaSubmit(e: FormEvent) {
    e.preventDefault();
    if (!mfaToken) return;
    setMfaError(null);
    setMfaLoading(true);
    try {
      const loggedInUser = await completeMfaLogin(mfaToken, mfaCode);
      navigate(loggedInUser.role === "ADMIN" ? "/admin" : "/app");
    } catch (err: any) {
      setMfaError(err.response?.data?.message ?? t("login.mfaError"));
    } finally {
      setMfaLoading(false);
    }
  }

  async function handleForgotSubmit(e: FormEvent) {
    e.preventDefault();
    setForgotLoading(true);
    try {
      const { data } = await api.post("/auth/password-reset-requests", { email: forgotEmail });
      setForgotMessage(data.message);
    } catch {
      setForgotMessage(t("login.forgotError"));
    } finally {
      setForgotLoading(false);
    }
  }

  if (mfaToken) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>{t("login.mfaTitle")}</h1>
          <p>{t("login.mfaSubtitle")}</p>
          <form className="form-grid" onSubmit={handleMfaSubmit}>
            <label>
              {t("login.mfaCode")}
              <input
                autoFocus
                inputMode="numeric"
                maxLength={6}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                required
              />
            </label>
            {mfaError && <span className="error-text">{mfaError}</span>}
            <button className="btn btn-primary" type="submit" disabled={mfaLoading || mfaCode.length !== 6}>
              {mfaLoading ? t("login.submitting") : t("login.mfaSubmit")}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setMfaToken(null);
                setMfaCode("");
                setMfaError(null);
              }}
            >
              {t("common.back")}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <h1>{t("login.title")}</h1>
        <p>{t("login.subtitle")}</p>
        <form className="form-grid" onSubmit={handleSubmit}>
          <label>
            {t("login.email")}
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label>
            {t("login.password")}
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && <span className="error-text">{error}</span>}
          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? t("login.submitting") : t("login.submit")}
          </button>
        </form>
        <p style={{ fontSize: "0.85rem", marginTop: 16 }}>
          <button
            type="button"
            onClick={() => {
              setShowForgot(true);
              setForgotEmail(email);
              setForgotMessage(null);
            }}
            style={{ background: "none", border: "none", padding: 0, color: "var(--primary)", cursor: "pointer", textDecoration: "underline" }}
          >
            {t("login.forgotPassword")}
          </button>
        </p>
        <p style={{ fontSize: "0.85rem", marginTop: 8 }}>
          {t("login.noAccount")} <Link to="/register">{t("login.registerLink")}</Link>
        </p>
      </div>

      {showForgot && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "var(--overlay-bg)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 2000,
            padding: 16,
          }}
        >
          <div className="card" style={{ maxWidth: 420, width: "100%" }}>
            <h3 style={{ marginTop: 0 }}>{t("login.forgotTitle")}</h3>
            {forgotMessage ? (
              <>
                <p>{forgotMessage}</p>
                <button className="btn btn-outline" onClick={() => setShowForgot(false)}>
                  {t("common.close")}
                </button>
              </>
            ) : (
              <form className="form-grid" onSubmit={handleForgotSubmit}>
                <p style={{ marginTop: 0, color: "var(--text-muted)", fontSize: "0.85rem" }}>{t("login.forgotExplain")}</p>
                <label>
                  {t("login.email")}
                  <input
                    type="email"
                    autoFocus
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    required
                  />
                </label>
                <div className="list-actions">
                  <button className="btn btn-primary" type="submit" disabled={forgotLoading}>
                    {forgotLoading ? t("login.submitting") : t("login.forgotSubmit")}
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => setShowForgot(false)}>
                    {t("common.cancel")}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
