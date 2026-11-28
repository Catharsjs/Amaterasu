import {
  needsNewsTranslation,
  translateNewsRow,
  sourceHash,
  resultHash,
} from "./news-translation.mjs";

export async function translatePublishedNews(
  sql,
  { translate = translateNewsRow, stopping = () => false } = {},
) {
  const rows =
    await sql`select id, title_uk, excerpt_uk, body_uk, title_en, excerpt_en, body_en, translation_source_hash, translation_result_hash from news_posts where status = 'published' and publish_website = true order by id`;
  const results = [];
  for (const row of rows.filter(needsNewsTranslation).slice(0, 10)) {
    if (stopping()) break;
    const translated = await translate(row);
    // Never overwrite a concurrent editor save, deletion or unpublish.
    const changed =
      await sql`update news_posts set title_en = ${translated.title_en}, excerpt_en = ${translated.excerpt_en}, body_en = ${translated.body_en}, translation_source_hash = ${sourceHash(row)}, translation_result_hash = ${resultHash(translated)} where id = ${row.id} and status = 'published' and publish_website = true and title_uk = ${row.title_uk} and excerpt_uk = ${row.excerpt_uk} and body_uk = ${row.body_uk} and title_en = ${row.title_en} and excerpt_en = ${row.excerpt_en} and body_en = ${row.body_en}`;
    results.push({ id: row.id, saved: Boolean(changed.count) });
  }
  return results;
}
