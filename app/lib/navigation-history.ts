export const navigationEntryKey = "amaterasuScrollKey";
export const navigationReturnKey = "amaterasuReturnTo";
export const navigationChanged = "amaterasu-navigation-change";

export function internalReturnPath(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 4096 ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\u0000-\u001f]/.test(value)
  )
    return "";
  try {
    const parsed = new URL(value, "https://local.invalid");
    return parsed.origin === "https://local.invalid"
      ? parsed.pathname + parsed.search + parsed.hash
      : "";
  } catch {
    return "";
  }
}

export function returnLabel(href: string, language: "uk" | "en") {
  const path = href.split(/[?#]/)[0];
  const uk = language === "uk";
  if (path === "/") return uk ? "Повернутися на головну" : "Back to home";
  if (path === "/events") return uk ? "До подій" : "Back to events";
  if (/^\/events\/[^/]+$/.test(path)) return uk ? "До події" : "Back to event";
  if (/^\/events\/[^/]+\/regulations$/.test(path))
    return uk ? "До регламенту" : "Back to regulations";
  if (/^\/events\/[^/]+\/register$/.test(path))
    return uk ? "До реєстрації" : "Back to registration";
  if (path === "/news") return uk ? "До новин" : "Back to news";
  if (path.startsWith("/news/")) return uk ? "До новини" : "Back to the article";
  if (path === "/pantheon") return uk ? "До пантеону" : "Back to the pantheon";
  if (path.startsWith("/pantheon/") || path.startsWith("/team/"))
    return uk ? "До біографії" : "Back to the biography";
  if (path === "/partners") return uk ? "До партнерів" : "Back to partners";
  if (path === "/about") return uk ? "Про нас" : "About us";
  if (path === "/profile") return uk ? "До профілю" : "Back to profile";
  if (path.startsWith("/admin")) return uk ? "До адміністрування" : "Back to administration";
  return uk ? "Назад" : "Back";
}
