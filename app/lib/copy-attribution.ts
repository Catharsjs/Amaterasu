const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character]!,
  );

export function attributedCopy(selectedText: string, sourceUrl: string, language: string) {
  const rights = `© Amaterasu Esports. ${language === "uk" ? "Всі права захищені." : "All rights reserved."}`;
  return {
    text: `${selectedText}\n\n${sourceUrl}\n${rights}`,
    html: `<div>${escapeHtml(selectedText).replace(/\r?\n/g, "<br>")}</div><p><a href="${escapeHtml(sourceUrl)}">${escapeHtml(sourceUrl)}</a><br>${rights}</p>`,
  };
}
