import "./page-masthead.css";
import { MastheadArtwork, type MastheadTheme } from "./masthead-artwork";

export function PageMasthead({
  eyebrow,
  title,
  intro,
  theme,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  theme: MastheadTheme;
}) {
  return (
    <header className={`page-masthead page-masthead-${theme}`}>
      <MastheadArtwork theme={theme} />
      <div className="page-masthead-inner">
        <p className="kicker">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="page-masthead-intro">{intro}</p>
      </div>
    </header>
  );
}
