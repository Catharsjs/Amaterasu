import "./brand-wordmark.css";

export function BrandWordmark() {
  return (
    <span className="brand-wordmark" aria-label="Amaterasu Esports">
      <span className="brand-wordmark-name" aria-hidden="true">
        AMATERASU
      </span>
      <span className="brand-wordmark-subtitle" aria-hidden="true">
        <span>ESPORTS</span>
        <span className="brand-wordmark-japanese" lang="ja">
          {Array.from("アマテラス", (letter, index) => (
            <span key={index}>{letter}</span>
          ))}
        </span>
      </span>
    </span>
  );
}
