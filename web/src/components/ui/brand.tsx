import Image from "next/image";
import Link from "next/link";
export const repo = "https://github.com/pritish-reddy/Sluice-webhooks";
export function Brand({
  dark = false,
  icon = false,
}: {
  dark?: boolean;
  icon?: boolean;
}) {
  return (
    <Link href="/" aria-label="Sluice home" className="brand">
      <Image
        src={`/brand/sluice-${icon ? "icon" : "horizontal"}-${dark ? "dark" : "color"}.svg`}
        alt="Sluice"
        width={icon ? 28 : 117}
        height={icon ? 28 : 30}
        unoptimized
      />
    </Link>
  );
}
