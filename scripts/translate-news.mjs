import postgres from "postgres";
import { translationConfigured } from "./news-translation.mjs";
import { translatePublishedNews } from "./news-translation-store.mjs";

const watch = process.argv.includes("--watch");
if (!translationConfigured()) {
  console.info("News translation disabled: set DEEPL_API_KEY to enable it.");
  if (watch) setInterval(() => {}, 3600000);
} else {
  const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
  let stopping = false;
  let retryAt = 0;
  async function run() {
    if (Date.now() < retryAt || stopping) return;
    try {
      for (const result of await translatePublishedNews(sql, { stopping: () => stopping })) {
        console.info(
          `News translation ${result.saved ? "saved" : "skipped after edit"}: ${result.id}`,
        );
      }
    } catch (error) {
      // Never log provider bodies, credentials or article contents.
      console.error(
        "News translation unavailable:",
        error?.code === "quota" ? "quota" : "check configuration or provider",
      );
      retryAt = Date.now() + 15 * 60000;
      if (!watch) process.exitCode = 1;
    }
  }
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () => {
      stopping = true;
    });
  do {
    await run();
    if (watch && !stopping) await new Promise((resolve) => setTimeout(resolve, 15000));
  } while (watch && !stopping);
  await sql.end();
}
