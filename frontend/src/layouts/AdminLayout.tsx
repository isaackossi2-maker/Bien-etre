import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/AuthContext";
import { useUnreadCount } from "../hooks/useUnreadCount";
import Avatar from "../components/Avatar";
import StarLogo from "../components/StarLogo";
import QuickSettings from "../components/QuickSettings";

export default function AdminLayout() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const unreadCount = useUnreadCount();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const links = [
    { to: "/admin", label: t("nav.dashboard"), end: true },
    { to: "/admin/users", label: t("nav.users") },
    { to: "/admin/exams", label: t("nav.exams") },
    { to: "/admin/meditations", label: t("nav.meditations") },
    { to: "/admin/questions", label: t("nav.discussions"), showUnread: true },
    { to: "/admin/results", label: t("nav.results") },
    { to: "/admin/logs", label: t("nav.logs") },
    { to: "/admin/reunion", label: t("nav.reunion") },
    { to: "/admin/bible", label: t("nav.bible") },
  ];

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Affiche le titre de la page courante dans la barre mobile (plutôt que le logo seul) pour
  // que l'utilisateur sache toujours où il se trouve sans devoir ouvrir le menu.
  const currentLink = useMemo(
    () => links.find((l) => (l.end ? location.pathname === l.to : location.pathname.startsWith(l.to))),
    [location.pathname] // eslint-disable-line react-hooks/exhaustive-deps
  );

  return (
    <div className="app-shell">
      <QuickSettings />
      <div className="mobile-topbar">
        <button className="hamburger-btn" aria-label="Menu" onClick={() => setMobileOpen((v) => !v)}>
          <span />
          <span />
          <span />
        </button>
        <span className="mobile-topbar-title">{currentLink ? currentLink.label : <StarLogo size={22} />}</span>
        <Link to="profile" className="mobile-topbar-avatar" aria-label={t("nav.settings")}>
          <Avatar name={user?.name} avatar={user?.avatar} size={30} />
        </Link>
      </div>

      <div className={`sidebar-backdrop ${mobileOpen ? "open" : ""}`} onClick={() => setMobileOpen(false)} />

      <aside className={`sidebar ${mobileOpen ? "open" : ""}`}>
        <div className="sidebar-brand" style={{ display: "flex", alignItems: "center" }}>
          <StarLogo size={26} />
        </div>
        <nav className="sidebar-nav">
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end} className={({ isActive }) => (isActive ? "active" : "")}>
              <span>{link.label}</span>
              {link.showUnread && unreadCount > 0 && <span className="badge-notify">{unreadCount}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-user" style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Avatar name={user?.name} avatar={user?.avatar} size={38} />
            <div>
              {user?.name}
              <small>{user?.email}</small>
            </div>
          </div>
          <Link to="profile" className="btn btn-outline" style={{ width: "100%", textDecoration: "none" }}>
            ⚙️ {t("nav.settings")}
          </Link>
          <button className="btn btn-outline" style={{ width: "100%" }} onClick={logout}>
            {t("nav.logout")}
          </button>
        </div>
      </aside>
      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}
