import Image from "next/image";
import { FormattedText } from "../lib/cms/content-views";
import { readNewsDocument, validNewsImageSize, newsBlockTypes } from "../lib/cms/news-blocks";
import { newsMediaSource } from "../lib/cms/news-media";
import "./news-blocks.css";
import { NewsVideo } from "./news-video";

export function NewsBody({ value }: { value: string }) {
  const document = readNewsDocument(value);
  return (
    <div className="news-article-blocks">
      <FormattedText text={document.intro} />
      {document.blocks.slice(0, 20).map((block, index) => {
        if (!block || !newsBlockTypes.includes(block.type)) return null;
        const video = block.mediaType === "video";
        const image =
          typeof block.imageUrl === "string" && newsMediaSource(block.imageUrl, video, true);
        return (
          <section className={`news-article-block news-article-block-${block.type}`} key={index}>
            {block.type !== "text" && image && validNewsImageSize(block.width, block.height) && (
              <figure>
                {block.mediaTitle?.trim() && (
                  <h3 className="news-media-title">{block.mediaTitle}</h3>
                )}
                {video ? (
                  <NewsVideo
                    src={image}
                    width={block.width}
                    height={block.height}
                    allowSeeking={block.allowSeeking === true}
                    label={block.alt || undefined}
                  />
                ) : (
                  <Image
                    src={image}
                    alt={String(block.alt || "")}
                    width={block.width}
                    height={block.height}
                    unoptimized
                  />
                )}
                {block.mediaCaption?.trim() && <figcaption>{block.mediaCaption}</figcaption>}
              </figure>
            )}
            {block.type !== "image" && typeof block.text === "string" && (
              <div className="news-article-block-text">
                <FormattedText text={block.text} />
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
