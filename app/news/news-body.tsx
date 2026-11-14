import Image from "next/image";
import { FormattedText } from "../lib/cms/content-views";
import { readNewsDocument, validNewsImageSize, newsBlockTypes } from "../lib/cms/news-blocks";
import { imageSource } from "../lib/cms/content-model";
import "./news-blocks.css";

export function NewsBody({ value }: { value: string }) {
  const document = readNewsDocument(value);
  return (
    <div className="news-article-blocks">
      <FormattedText text={document.intro} />
      {document.blocks.slice(0, 20).map((block, index) => {
        if (!block || !newsBlockTypes.includes(block.type)) return null;
        const image = typeof block.imageUrl === "string" && imageSource(block.imageUrl);
        return (
          <section className={`news-article-block news-article-block-${block.type}`} key={index}>
            {block.type !== "text" && image && validNewsImageSize(block.width, block.height) && (
              <figure>
                <Image
                  src={image}
                  alt={String(block.alt || "")}
                  width={block.width}
                  height={block.height}
                  unoptimized
                />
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
