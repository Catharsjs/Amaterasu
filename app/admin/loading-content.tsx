"use client";

import { useAdminTranslation } from "./admin-i18n";

export function AdminLoadingContent({ members = false }: { members?: boolean }) {
  const { t } = useAdminTranslation();
  return (
    <div
      className={`cms-loading-content${members ? " cms-members-placeholder" : ""}`}
      role="status"
      aria-busy="true"
    >
      <span className="cms-loading-label">{t("Завантаження…")}</span>
      {members ? (
        <div className="cms-members-table" aria-hidden="true">
          <div className="cms-member-head" />
          <div className="cms-member-row" />
          <div className="cms-member-row" />
          <div className="cms-member-row" />
        </div>
      ) : (
        <>
          <div className="cms-loading-row" aria-hidden="true" />
          <div className="cms-loading-row" aria-hidden="true" />
          <div className="cms-loading-row" aria-hidden="true" />
        </>
      )}
    </div>
  );
}
