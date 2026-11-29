"use client";
import { useEffect, useState } from "react";
export type RosterPlayer = {
  id: number;
  publicId: string;
  nickname: string;
  playerRole: string;
  discord: string;
};
type SearchPlayer = {
  id: number;
  publicId: string;
  nickname: string;
  gameNickname: string;
  registered: boolean;
};
export function PlayerSelector({
  eventId,
  value,
  onChange,
  excludedIds,
  locked,
  lang,
}: {
  eventId: number;
  value: RosterPlayer | null;
  onChange: (value: RosterPlayer | null) => void;
  excludedIds: number[];
  locked?: boolean;
  lang: "uk" | "en";
}) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<SearchPlayer[]>([]);
  const [failed, setFailed] = useState(false);
  const [searched, setSearched] = useState(false);
  const uk = lang === "uk";
  useEffect(() => {
    if (value || query.trim().length < 1) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/events/${eventId}/players?q=${encodeURIComponent(query.trim())}`, {
        cache: "no-store",
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) throw new Error();
          return response.json();
        })
        .then((result) => {
          setRows(result.players);
          setFailed(false);
          setSearched(true);
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailed(true);
        });
    }, 250);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [eventId, query, value]);
  return (
    <div className="event-roster-player">
      {value ? (
        <>
          <div className="event-roster-selected">
            <strong>
              {value.nickname} <small>#{value.publicId}</small>
            </strong>
            {!locked && (
              <button
                type="button"
                onClick={() => {
                  onChange(null);
                  setQuery("");
                  setRows([]);
                }}
              >
                {uk ? "Замінити" : "Replace"}
              </button>
            )}
          </div>
          <div className="event-roster-fields">
            <label>
              {uk ? "Ігрова роль" : "In-game role"}
              <input
                maxLength={60}
                value={value.playerRole}
                onChange={(event) => onChange({ ...value, playerRole: event.target.value })}
              />
            </label>
            {!locked && (
              <label>
                {uk ? "Discord (необов’язково)" : "Discord (optional)"}
                <input
                  maxLength={100}
                  value={value.discord}
                  onChange={(event) => onChange({ ...value, discord: event.target.value })}
                />
              </label>
            )}
          </div>
        </>
      ) : (
        <>
          <label>
            {uk ? "Нікнейм або ID профілю гравця" : "Player nickname or profile ID"}
            <input
              autoComplete="off"
              maxLength={60}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setRows([]);
                setSearched(false);
                setFailed(false);
              }}
            />
          </label>
          {failed && (
            <p role="alert">
              {uk ? "Пошук тимчасово недоступний." : "Search is temporarily unavailable."}
            </p>
          )}
          {query && (
            <ul className="event-player-results">
              {rows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    disabled={row.registered || excludedIds.includes(row.id)}
                    onClick={() =>
                      onChange({
                        id: row.id,
                        publicId: row.publicId,
                        nickname: row.nickname,
                        playerRole: "",
                        discord: "",
                      })
                    }
                  >
                    <strong>{row.nickname}</strong>
                    <span>
                      #{row.publicId} · {row.gameNickname}
                      {row.registered
                        ? uk
                          ? " · уже зареєстрований"
                          : " · already registered"
                        : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {query && searched && !rows.length && !failed && (
            <p role="status">
              {uk
                ? "Гравця не знайдено. Перевірте нікнейм або ID профілю."
                : "No player found. Check the nickname or profile ID."}
            </p>
          )}
        </>
      )}
    </div>
  );
}
