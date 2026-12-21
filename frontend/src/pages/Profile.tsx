import { FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/AuthContext";
import { api } from "../api/client";
import Avatar from "../components/Avatar";
import { resizeImageToDataUrl } from "../utils/image";
import { Theme, useTheme } from "../theme/ThemeContext";
import { getExistingSubscription, isPushSupported, subscribeToPush, unsubscribeFromPush } from "../push/pushSubscription";

const LANGUAGE_OPTIONS: { value: "fr" | "en"; label: string; flag: string }[] = [
  { value: "fr", label: "Français", flag: "🇫🇷" },
  { value: "en", label: "English", flag: "🇬🇧" },
];

type Tab = "profile" | "security" | "notifications";

export default function Profile() {
  const { t, i18n } = useTranslation();
  const { user, updateProfile, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [tab, setTab] = useState<Tab>("profile");

  const THEME_OPTIONS: { value: Theme; label: string; icon: string }[] = [
    { value: "system", label: t("profile.themeSystem"), icon: "🖥️" },
    { value: "light", label: t("profile.themeLight"), icon: "☀️" },
    { value: "dark", label: t("profile.themeDark"), icon: "🌙" },
  ];

  // --- Onglet Profil : nom, email, avatar ---
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [profileCurrentPassword, setProfileCurrentPassword] = useState("");
  const [avatarPreview, setAvatarPreview] = useState<string | null>(user?.avatar ?? null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const emailChanged = email !== user?.email;
  const avatarChanged = avatarPreview !== (user?.avatar ?? null);

  async function handleAvatarSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarError(null);
    if (!file.type.startsWith("image/")) {
      setAvatarError(t("profile.invalidImage"));
      return;
    }
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setAvatarPreview(dataUrl);
    } catch {
      setAvatarError(t("profile.imageError"));
    }
  }

  async function handleProfileSubmit(e: FormEvent) {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);
    setProfileSaving(true);
    try {
      await updateProfile({
        name: name !== user?.name ? name : undefined,
        email: emailChanged ? email : undefined,
        currentPassword: emailChanged ? profileCurrentPassword : undefined,
        avatar: avatarChanged ? avatarPreview : undefined,
      });
      setProfileCurrentPassword("");
      setProfileSuccess(t("profile.saveSuccess"));
    } catch (err: any) {
      setProfileError(err.response?.data?.message ?? t("profile.saveError"));
    } finally {
      setProfileSaving(false);
    }
  }

  // --- Onglet Sécurité : mot de passe ---
  const [newPassword, setNewPassword] = useState("");
  const [passwordCurrentPassword, setPasswordCurrentPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);

  async function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);
    setPasswordSaving(true);
    try {
      await updateProfile({ password: newPassword, currentPassword: passwordCurrentPassword });
      setNewPassword("");
      setPasswordCurrentPassword("");
      setPasswordSuccess(t("profile.security.passwordSuccess"));
    } catch (err: any) {
      setPasswordError(err.response?.data?.message ?? t("profile.security.passwordError"));
    } finally {
      setPasswordSaving(false);
    }
  }

  // --- Onglet Sécurité : double authentification (TOTP) ---
  const [mfaSetup, setMfaSetup] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [mfaEnrollCode, setMfaEnrollCode] = useState("");
  const [mfaEnrollError, setMfaEnrollError] = useState<string | null>(null);
  const [mfaEnrollSaving, setMfaEnrollSaving] = useState(false);
  const [mfaSetupLoading, setMfaSetupLoading] = useState(false);

  const [showMfaDisable, setShowMfaDisable] = useState(false);
  const [mfaDisablePassword, setMfaDisablePassword] = useState("");
  const [mfaDisableError, setMfaDisableError] = useState<string | null>(null);
  const [mfaDisableSaving, setMfaDisableSaving] = useState(false);

  async function startMfaSetup() {
    setMfaEnrollError(null);
    setMfaSetupLoading(true);
    try {
      const { data } = await api.post("/auth/mfa/setup");
      setMfaSetup({ qrDataUrl: data.qrDataUrl, secret: data.secret });
    } catch {
      setMfaEnrollError(t("profile.security.mfaEnableError"));
    } finally {
      setMfaSetupLoading(false);
    }
  }

  async function confirmMfaEnroll(e: FormEvent) {
    e.preventDefault();
    setMfaEnrollError(null);
    setMfaEnrollSaving(true);
    try {
      await api.post("/auth/mfa/enable", { code: mfaEnrollCode });
      await refreshUser();
      setMfaSetup(null);
      setMfaEnrollCode("");
    } catch (err: any) {
      setMfaEnrollError(err.response?.data?.message ?? t("profile.security.mfaEnableError"));
    } finally {
      setMfaEnrollSaving(false);
    }
  }

  async function confirmMfaDisable(e: FormEvent) {
    e.preventDefault();
    setMfaDisableError(null);
    setMfaDisableSaving(true);
    try {
      await api.post("/auth/mfa/disable", { currentPassword: mfaDisablePassword });
      await refreshUser();
      setShowMfaDisable(false);
      setMfaDisablePassword("");
    } catch (err: any) {
      setMfaDisableError(err.response?.data?.message ?? t("profile.security.mfaDisableError"));
    } finally {
      setMfaDisableSaving(false);
    }
  }

  // --- Onglet Notifications : notifications push (appels reçus app fermée) ---
  const [pushSupported, setPushSupported] = useState(true);
  const [pushEnabled, setPushEnabled] = useState<boolean | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushSaving, setPushSaving] = useState(false);

  useEffect(() => {
    if (!isPushSupported()) {
      setPushSupported(false);
      setPushEnabled(false);
      return;
    }
    getExistingSubscription()
      .then((sub) => setPushEnabled(!!sub))
      .catch(() => setPushEnabled(false));
  }, []);

  async function handlePushEnable() {
    setPushError(null);
    setPushSaving(true);
    try {
      await subscribeToPush();
      setPushEnabled(true);
    } catch (err: any) {
      const reason = err?.message;
      setPushError(
        reason === "denied"
          ? t("profile.notifications.permissionDenied")
          : reason === "not-configured"
          ? t("profile.notifications.notConfigured")
          : t("profile.notifications.enableError")
      );
    } finally {
      setPushSaving(false);
    }
  }

  async function handlePushDisable() {
    setPushError(null);
    setPushSaving(true);
    try {
      await unsubscribeFromPush();
      setPushEnabled(false);
    } catch {
      setPushError(t("profile.notifications.disableError"));
    } finally {
      setPushSaving(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>{t("profile.title")}</h1>
      </div>

      <div className="list-actions" style={{ marginBottom: 20 }}>
        <button
          type="button"
          className={tab === "profile" ? "btn btn-primary" : "btn btn-outline"}
          onClick={() => setTab("profile")}
        >
          {t("profile.tabProfile")}
        </button>
        <button
          type="button"
          className={tab === "security" ? "btn btn-primary" : "btn btn-outline"}
          onClick={() => setTab("security")}
        >
          {t("profile.tabSecurity")}
        </button>
        <button
          type="button"
          className={tab === "notifications" ? "btn btn-primary" : "btn btn-outline"}
          onClick={() => setTab("notifications")}
        >
          {t("profile.tabNotifications")}
        </button>
      </div>

      {tab === "profile" && (
        <>
          <div className="card" style={{ maxWidth: 480, marginBottom: 20 }}>
            <h3 style={{ marginTop: 0 }}>{t("profile.appearance")}</h3>
            <div className="list-actions">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={theme === opt.value ? "btn btn-primary" : "btn btn-outline"}
                  onClick={() => setTheme(opt.value)}
                >
                  {opt.icon} {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="card" style={{ maxWidth: 480, marginBottom: 20 }}>
            <h3 style={{ marginTop: 0 }}>{t("profile.language")}</h3>
            <div className="list-actions">
              {LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={i18n.language === opt.value ? "btn btn-primary" : "btn btn-outline"}
                  onClick={() => i18n.changeLanguage(opt.value)}
                >
                  {opt.flag} {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="card" style={{ maxWidth: 480 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 20 }}>
              <Avatar name={name || user?.name} avatar={avatarPreview} size={72} />
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="list-actions">
                  <button type="button" className="btn btn-outline" onClick={() => fileInputRef.current?.click()}>
                    {t("profile.changePhoto")}
                  </button>
                  {avatarPreview && (
                    <button type="button" className="btn btn-outline" onClick={() => setAvatarPreview(null)}>
                      {t("profile.remove")}
                    </button>
                  )}
                </div>
                <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarSelect} style={{ display: "none" }} />
                {avatarError && <span className="error-text">{avatarError}</span>}
              </div>
            </div>

            <form className="form-grid" onSubmit={handleProfileSubmit}>
              <label>
                {t("profile.fullName")}
                <input value={name} onChange={(e) => setName(e.target.value)} required />
              </label>
              <label>
                {t("profile.email")}
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </label>
              {emailChanged && (
                <label>
                  {t("profile.currentPassword")}
                  <input
                    type="password"
                    value={profileCurrentPassword}
                    onChange={(e) => setProfileCurrentPassword(e.target.value)}
                    required
                  />
                </label>
              )}
              {profileError && <span className="error-text">{profileError}</span>}
              {profileSuccess && <span style={{ color: "var(--success)", fontSize: "0.85rem" }}>{profileSuccess}</span>}
              <button className="btn btn-primary" type="submit" disabled={profileSaving}>
                {profileSaving ? t("common.saving") : t("common.save")}
              </button>
            </form>
          </div>
        </>
      )}

      {tab === "security" && (
        <>
          <div className="card" style={{ maxWidth: 480, marginBottom: 20 }}>
            <h3 style={{ marginTop: 0 }}>{t("profile.security.changePassword")}</h3>
            <form className="form-grid" onSubmit={handlePasswordSubmit}>
              <label>
                {t("profile.security.currentPassword")}
                <input
                  type="password"
                  value={passwordCurrentPassword}
                  onChange={(e) => setPasswordCurrentPassword(e.target.value)}
                  required
                />
              </label>
              <label>
                {t("profile.security.newPassword")}
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={6}
                  required
                />
              </label>
              {passwordError && <span className="error-text">{passwordError}</span>}
              {passwordSuccess && <span style={{ color: "var(--success)", fontSize: "0.85rem" }}>{passwordSuccess}</span>}
              <button className="btn btn-primary" type="submit" disabled={passwordSaving}>
                {passwordSaving ? t("common.saving") : t("common.save")}
              </button>
            </form>
          </div>

          <div className="card" style={{ maxWidth: 480 }}>
            <h3 style={{ marginTop: 0 }}>{t("profile.security.mfaTitle")}</h3>

            {user?.mfaEnabled ? (
              <>
                <p style={{ color: "var(--success)", fontWeight: 600 }}>✓ {t("profile.security.mfaEnabledLabel")}</p>
                {!showMfaDisable ? (
                  <button type="button" className="btn btn-danger" onClick={() => setShowMfaDisable(true)}>
                    {t("profile.security.mfaDisableButton")}
                  </button>
                ) : (
                  <form className="form-grid" onSubmit={confirmMfaDisable}>
                    <label>
                      {t("profile.security.mfaDisableConfirmLabel")}
                      <input
                        type="password"
                        autoFocus
                        value={mfaDisablePassword}
                        onChange={(e) => setMfaDisablePassword(e.target.value)}
                        required
                      />
                    </label>
                    {mfaDisableError && <span className="error-text">{mfaDisableError}</span>}
                    <div className="list-actions">
                      <button className="btn btn-danger" type="submit" disabled={mfaDisableSaving}>
                        {mfaDisableSaving ? t("common.saving") : t("profile.security.mfaDisableButton")}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => {
                          setShowMfaDisable(false);
                          setMfaDisablePassword("");
                          setMfaDisableError(null);
                        }}
                      >
                        {t("common.cancel")}
                      </button>
                    </div>
                  </form>
                )}
              </>
            ) : mfaSetup ? (
              <form className="form-grid" onSubmit={confirmMfaEnroll}>
                <p style={{ marginTop: 0, color: "var(--text-muted)", fontSize: "0.85rem" }}>
                  {t("profile.security.mfaScanInstructions")}
                </p>
                <img src={mfaSetup.qrDataUrl} alt="QR code" style={{ width: 200, height: 200, alignSelf: "center" }} />
                <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", wordBreak: "break-all" }}>
                  {t("profile.security.mfaManualSecret")} <code>{mfaSetup.secret}</code>
                </p>
                <label>
                  {t("profile.security.mfaCodeLabel")}
                  <input
                    autoFocus
                    inputMode="numeric"
                    maxLength={6}
                    value={mfaEnrollCode}
                    onChange={(e) => setMfaEnrollCode(e.target.value.replace(/\D/g, ""))}
                    required
                  />
                </label>
                {mfaEnrollError && <span className="error-text">{mfaEnrollError}</span>}
                <div className="list-actions">
                  <button className="btn btn-primary" type="submit" disabled={mfaEnrollSaving || mfaEnrollCode.length !== 6}>
                    {mfaEnrollSaving ? t("common.saving") : t("profile.security.mfaConfirmButton")}
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => setMfaSetup(null)}>
                    {t("common.cancel")}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p style={{ marginTop: 0, color: "var(--text-muted)" }}>{t("profile.security.mfaDisabledLabel")}</p>
                {mfaEnrollError && <p className="error-text">{mfaEnrollError}</p>}
                <button type="button" className="btn btn-primary" onClick={startMfaSetup} disabled={mfaSetupLoading}>
                  {mfaSetupLoading ? t("common.saving") : t("profile.security.mfaEnableButton")}
                </button>
              </>
            )}
          </div>
        </>
      )}

      {tab === "notifications" && (
        <div className="card" style={{ maxWidth: 480 }}>
          <h3 style={{ marginTop: 0 }}>{t("profile.notifications.title")}</h3>
          <p style={{ marginTop: 0, color: "var(--text-muted)" }}>{t("profile.notifications.explain")}</p>

          {!pushSupported ? (
            <p className="error-text">{t("profile.notifications.unsupported")}</p>
          ) : pushEnabled === null ? (
            <p style={{ color: "var(--text-muted)" }}>{t("common.loading")}</p>
          ) : pushEnabled ? (
            <>
              <p style={{ color: "var(--success)", fontWeight: 600 }}>✓ {t("profile.notifications.enabledLabel")}</p>
              {pushError && <p className="error-text">{pushError}</p>}
              <button type="button" className="btn btn-danger" onClick={handlePushDisable} disabled={pushSaving}>
                {pushSaving ? t("common.saving") : t("profile.notifications.disableButton")}
              </button>
            </>
          ) : (
            <>
              <p style={{ color: "var(--text-muted)" }}>{t("profile.notifications.disabledLabel")}</p>
              {pushError && <p className="error-text">{pushError}</p>}
              <button type="button" className="btn btn-primary" onClick={handlePushEnable} disabled={pushSaving}>
                {pushSaving ? t("common.saving") : t("profile.notifications.enableButton")}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
