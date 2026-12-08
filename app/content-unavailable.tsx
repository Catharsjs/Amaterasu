"use client";

export function ContentUnavailable({ en, onRetry }: { en: boolean; onRetry?: () => void }) {
  return (
    <section className="content-empty content-unavailable" role="alert">
      <h2>{en ? "Could not load the content" : "Не вдалося завантажити матеріали"}</h2>
      <p>
        {en
          ? "The service is temporarily unavailable. Please try again."
          : "Сервіс тимчасово недоступний. Спробуйте ще раз."}
      </p>
      <button
        type="button"
        className="primary-btn"
        onClick={onRetry || (() => window.location.reload())}
      >
        {en ? "Try again" : "Спробувати ще раз"}
      </button>
    </section>
  );
}
