"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { collections } from "../lib/cms/config";
import { canManageSection, canViewMembers, type EffectiveRole } from "../lib/access";
import { adminPath } from "./routes";
import { useAdminTranslation } from "./admin-i18n";

export function AdminSidebar({
  section,
  role,
  busy = false,
  onNavigate,
}: {
  section: string;
  role: EffectiveRole;
  busy?: boolean;
  onNavigate?: (section: string) => void;
}) {
  const { t } = useAdminTranslation(),
    router = useRouter();
  const sections = Object.entries(collections)
    .filter(
      ([key]) => key !== "pantheon" && !key.startsWith("page-") && canManageSection(role, key),
    )
    .map(([key, config]) => ({
      key: key === "settings" ? "advertising" : key,
      label: key === "settings" ? "Реклама" : config.label,
      path: adminPath(key === "settings" ? "advertising" : key),
    }));
  if (canViewMembers(role))
    sections.unshift({ key: "members", label: t("Учасники"), path: "/admin/members" });
  const eventsIndex = sections.findIndex((item) => item.key === "events");
  if (eventsIndex >= 0) {
    const [events] = sections.splice(eventsIndex, 1);
    sections.splice(Math.min(1, sections.length), 0, events);
  }
  if (canViewMembers(role)) sections.push({ key: "logs", label: t("Логи"), path: "/admin/logs" });
  if (canManageSection(role, "analytics"))
    sections.push({ key: "analytics", label: t("Аналітика"), path: "/admin/analytics" });
  const slug = ["members", "logs", "analytics"].includes(section)
    ? section.toUpperCase()
    : adminPath(section).split("/").at(-1)?.toUpperCase();
  const activeSection = section === "settings" ? "advertising" : section;
  const paths = sections.map((item) => item.path).join("\n");
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const path of paths.split("\n")) router.prefetch(path);
    }, 150);
    return () => clearTimeout(timer);
  }, [paths, router]);
  return (
    <aside className="cms-sidebar">
      <p className="cms-eyebrow">ADMINCONSOLE/{slug}</p>
      <nav aria-label={t("Керування контентом")}>
        {sections.map((item, index) => (
          <button
            key={item.key}
            disabled={busy}
            aria-current={activeSection === item.key ? "page" : undefined}
            className={activeSection === item.key ? "active" : ""}
            onPointerEnter={() => {
              if (!busy) router.prefetch(item.path);
            }}
            onFocus={() => {
              if (!busy) router.prefetch(item.path);
            }}
            onClick={() =>
              !["members", "logs", "analytics"].includes(item.key) && onNavigate
                ? onNavigate(item.key)
                : router.push(item.path, { scroll: false })
            }
          >
            <span>{String(index + 1).padStart(2, "0")}</span>
            {t(item.label)}
            <b>↗</b>
          </button>
        ))}
      </nav>
      <div className="cms-sidebar-footer">
        {role === "owner" ? "GOD MODE" : role === "admin" ? "ADMIN MODE" : "EDITOR MODE"}
        <span>
          {t(
            role === "owner"
              ? "З великими правами доступу приходить велика відповідальність"
              : "Працюйте уважно: зміни впливають на вміст сайту.",
          )}
        </span>
      </div>
    </aside>
  );
}
