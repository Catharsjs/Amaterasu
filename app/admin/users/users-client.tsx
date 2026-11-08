"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "../../use-language";
import { SiteFooter, SiteHeader } from "../../site-chrome";

type UserRow = {
  email: string;
  displayName: string;
  nickname: string;
  role: "user" | "editor" | "admin";
  createdAt: string;
};

export default function UsersClient({ ownerEmail }: { ownerEmail: string }) {
  const { lang } = useLanguage();
  const en = lang === "en";
  const [users, setUsers] = useState<UserRow[]>([]);
  const [notice, setNotice] = useState("");
  const load = () =>
    fetch("/api/admin/users")
      .then((r) => r.json())
      .then((data) => setUsers(data.users || []));
  useEffect(() => {
    load();
  }, []);
  async function changeRole(email: string, role: UserRow["role"]) {
    setNotice(en ? "Saving permissions…" : "Зберігаємо права…");
    const response = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, role }),
    });
    const data = await response.json();
    setNotice(
      response.ok
        ? en
          ? "Permissions updated."
          : "Права оновлено."
        : data.error || (en ? "Could not change permissions." : "Не вдалося змінити права."),
    );
    if (response.ok) load();
  }
  return (
    <>
      <SiteHeader />
      <main className="account-shell users-shell">
        <section className="users-intro">
          <p className="profile-kicker">OWNER CONTROL</p>
          <h1>{en ? "User permissions" : "Права користувачів"}</h1>
          <p>
            {en ? (
              <>
                Only <b>{ownerEmail}</b> can change roles. The Owner role is fixed in code and
                cannot be edited.
              </>
            ) : (
              <>
                Тільки <b>{ownerEmail}</b> може змінювати ролі. Роль власника закріплена в коді й не
                редагується.
              </>
            )}
          </p>
        </section>
        <section className="users-table">
          <div className="user-row owner-row">
            <div>
              <b>{en ? "Owner" : "Власник"}</b>
              <span>{ownerEmail}</span>
            </div>
            <strong>OWNER</strong>
          </div>
          {users
            .filter((u) => u.email !== ownerEmail.toLowerCase())
            .map((user) => (
              <div className="user-row" key={user.email}>
                <div>
                  <b>{user.nickname || user.displayName}</b>
                  <span>{user.email}</span>
                </div>
                <select
                  value={user.role}
                  onChange={(e) => changeRole(user.email, e.target.value as UserRow["role"])}
                >
                  <option value="user">{en ? "User" : "Користувач"}</option>
                  <option value="editor">{en ? "Editor" : "Редактор"}</option>
                  <option value="admin">{en ? "Administrator" : "Адміністратор"}</option>
                </select>
              </div>
            ))}
          {!users.length && (
            <p className="table-empty">
              {en
                ? "Other users will appear here after their first sign-in."
                : "Інші користувачі з’являться тут після першого входу."}
            </p>
          )}
        </section>
        {notice && <p className="form-notice">{notice}</p>}
      </main>
      <SiteFooter />
    </>
  );
}
