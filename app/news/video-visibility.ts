export function observeVideoVisibility(element: Element, update: (visible: boolean) => void) {
  let visible = false;
  const refresh = () => update(visible && !document.hidden);
  const observer = new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.15;
      refresh();
    },
    { threshold: [0, 0.15] },
  );
  observer.observe(element);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    observer.disconnect();
    document.removeEventListener("visibilitychange", refresh);
    update(false);
  };
}
