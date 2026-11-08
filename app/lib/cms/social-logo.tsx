import { imageSource } from "./content-model";

export function socialLogoSource(name: string, imageUrl?: string) {
  const custom = imageSource(imageUrl || "");
  if (custom) return custom;
  const brand = name.toLowerCase();
  return ["discord", "telegram", "youtube", "tiktok", "twitch"].includes(brand)
    ? `/assets/${brand}.svg`
    : "";
}
export function SocialLogo({ name, imageUrl }: { name: string; imageUrl?: string }) {
  const source = socialLogoSource(name, imageUrl);
  return source ? (
    <i
      className="social-icon"
      aria-hidden="true"
      style={{
        maskImage: `url(${JSON.stringify(source)})`,
        WebkitMaskImage: `url(${JSON.stringify(source)})`,
      }}
    />
  ) : (
    <span className="cms-social-initial" aria-hidden="true">
      {name.slice(0, 1)}
    </span>
  );
}
