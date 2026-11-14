import "./page-masthead.css";

export function PageMasthead({
  eyebrow,
  title,
  intro,
}: {
  eyebrow: string;
  title: string;
  intro: string;
}) {
  return (
    <header className="page-masthead">
      <div className="page-masthead-inner">
        <p className="kicker">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="page-masthead-intro">{intro}</p>
      </div>
    </header>
  );
}
