import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import {
  translateTexts,
  translateNewsRow,
  needsNewsTranslation,
  sourceHash,
  resultHash,
} from "./news-translation.mjs";
import { translatePublishedNews } from "./news-translation-store.mjs";

const previousKey = process.env.DEEPL_API_KEY;
try {
  delete process.env.DEEPL_API_KEY;
  await assert.rejects(translateTexts(["Hello"], "UK"), (e) => e.code === "not-configured");
  process.env.DEEPL_API_KEY = "test-only:fx";
  const calls = [];
  const fetcher = async (url, options) => {
    assert.equal(url, "https://api-free.deepl.com/v2/translate");
    assert.equal(options.headers.Authorization, "DeepL-Auth-Key test-only:fx");
    assert.equal(options.redirect, "error");
    const body = JSON.parse(options.body);
    calls.push(body);
    assert.ok(Buffer.byteLength(options.body) < 128 * 1024);
    assert.ok(body.text.length <= 50);
    return Response.json({
      translations: body.text.map((text) => ({
        text: text
          .replaceAll("Привіт", "Hello")
          .replaceAll("оновлення", "update")
          .replaceAll("Hello world", "Привіт світе"),
      })),
    });
  };
  const [translated] = await translateTexts(
    ["## Привіт\n\n**оновлення** [Привіт](https://example.com/news?x=1&y=2)\n- Привіт"],
    "EN-GB",
    { source: "UK", fetcher },
  );
  assert.equal(
    translated,
    "## Hello\n\n**update** [Hello](https://example.com/news?x=1&y=2)\n- Hello",
  );
  assert.equal(calls[0].source_lang, "UK");
  const [uk] = await translateTexts(["Hello world"], "UK", { fetcher });
  assert.equal(uk, "Привіт світе");
  assert.equal(calls.at(-1).source_lang, undefined);
  await translateTexts(
    Array.from({ length: 70 }, () => "Привіт"),
    "UK",
    { fetcher },
  );
  await assert.rejects(
    translateTexts(["Привіт"], "UK", { fetcher: async () => new Response(null, { status: 456 }) }),
    (e) => e.code === "quota",
  );
  await assert.rejects(
    translateTexts(["[Привіт](https://example.com)"], "UK", {
      fetcher: async () => Response.json({ translations: [{ text: "Bad" }] }),
    }),
    (e) => e.code === "invalid-response",
  );
  await assert.rejects(
    translateTexts(["Привіт"], "UK", { fetcher: async () => Response.json({ translations: [] }) }),
    (e) => e.code === "invalid-response",
  );
  const block = {
    id: "media-1",
    type: "image",
    text: "Привіт",
    imageUrl: "https://cdn.example/video.mp4",
    mediaType: "video",
    allowSeeking: false,
    width: 1280,
    height: 720,
    alt: "Привіт",
    mediaTitle: "Привіт",
    mediaCaption: "оновлення",
  };
  const row = {
    id: 1,
    title_uk: "Привіт",
    excerpt_uk: "оновлення",
    body_uk: "<!-- amaterasu-news:v1 -->\n" + JSON.stringify({ intro: "Привіт", blocks: [block] }),
    title_en: "",
    excerpt_en: "",
    body_en: "",
    translation_source_hash: "",
    translation_result_hash: "",
  };
  const result = await translateNewsRow(row, { fetcher });
  const document = JSON.parse(result.body_en.split("\n").slice(1).join("\n"));
  assert.equal(document.intro, "Hello");
  assert.deepEqual(document.blocks[0], {
    ...block,
    text: "Hello",
    alt: "Hello",
    mediaTitle: "Hello",
    mediaCaption: "update",
  });
  assert.equal(needsNewsTranslation(row), true);
  assert.equal(needsNewsTranslation({ ...row, ...result }), false);
  const generated = {
    ...row,
    ...result,
    translation_source_hash: sourceHash(row),
    translation_result_hash: resultHash(result),
  };
  assert.equal(needsNewsTranslation(generated), false);
  assert.equal(needsNewsTranslation({ ...generated, title_uk: "Нова назва" }), true);
  assert.equal(
    needsNewsTranslation({ ...generated, title_uk: "Нова назва", title_en: "Human edit" }),
    false,
  );

  const db = await PGlite.create();
  try {
    await db.exec(
      "create table news_posts (id int primary key, status text default 'published', publish_website boolean default true, title_uk text, excerpt_uk text, body_uk text, title_en text default '', excerpt_en text default '', body_en text default '')",
    );
    await db.exec(
      await readFile(
        new URL("../drizzle-pg/0012_complete_captain_midlands.sql", import.meta.url),
        "utf8",
      ),
    );
    const sql = async (strings, ...values) => {
      const query = strings.reduce(
        (out, part, index) => out + (index ? "$" + index : "") + part,
        "",
      );
      const response = await db.query(query, values);
      if (/^select/i.test(query)) return response.rows;
      return { count: response.affectedRows };
    };
    await db.query(
      "insert into news_posts (id,title_uk,excerpt_uk,body_uk) values (1,$1,$2,$3),(2,$1,$2,$3),(3,$1,$2,$3)",
      [row.title_uk, row.excerpt_uk, row.body_uk],
    );
    await db.exec("update news_posts set status = 'draft' where id=3");
    const translate = async (record) => {
      if (record.id === 2)
        await db.exec("update news_posts set title_uk='Concurrent edit' where id=2");
      return translateNewsRow(record, { fetcher });
    };
    assert.deepEqual(await translatePublishedNews(sql, { translate }), [
      { id: 1, saved: true },
      { id: 2, saved: false },
    ]);
    assert.equal(
      (await db.query("select title_en from news_posts where id=3")).rows[0].title_en,
      "",
    );
    await db.exec("update news_posts set status='draft' where id=2");
    assert.deepEqual(
      await translatePublishedNews(sql, {
        translate: () => {
          throw Error("Should reuse saved translations");
        },
      }),
      [],
    );
    await db.exec("update news_posts set title_uk='Привіт оновлення' where id=1");
    assert.deepEqual(await translatePublishedNews(sql, { translate }), [{ id: 1, saved: true }]);
    await db.exec("update news_posts set title_en='Manual',title_uk='Edited again' where id=1");
    assert.deepEqual(
      await translatePublishedNews(sql, {
        translate: () => {
          throw Error("Manual edits are protected");
        },
      }),
      [],
    );
  } finally {
    await db.close();
  }
  console.log(
    "PASS: UK/EN translation, bounded authenticated provider requests, Markdown/media preservation, quota failures, SQL migration, saved backfill, source changes, manual edits and concurrent-save protection.",
  );
} finally {
  if (previousKey === undefined) delete process.env.DEEPL_API_KEY;
  else process.env.DEEPL_API_KEY = previousKey;
}
