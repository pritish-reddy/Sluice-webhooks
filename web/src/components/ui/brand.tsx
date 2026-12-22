import Image from "next/image";
import Link from "next/link";
export const repo = "https://github.com/pritish-reddy/Sluice-webhooks";

export function BrandMark({
  dark,
  icon = false,
}: {
  dark?: boolean;
  icon?: boolean;
}) {
  const kind = icon ? "icon" : "horizontal";
  const size = icon ? 28 : 117;
  if (dark !== undefined)
    return (
      <Image
        src={`/brand/sluice-${kind}-${dark ? "dark" : "color"}.svg`}
        alt=""
        width={size}
        height={icon ? 28 : 30}
        unoptimized
      />
    );
  return (
    <span className="brandMarks" aria-hidden="true">
      <Image
        className="brandMarkColor"
        src={`/brand/sluice-${kind}-color.svg`}
        alt=""
        width={size}
        height={icon ? 28 : 30}
        unoptimized
      />
      <Image
        className="brandMarkDark"
        src={`/brand/sluice-${kind}-dark.svg`}
        alt=""
        width={size}
        height={icon ? 28 : 30}
        unoptimized
      />
    </span>
  );
}

export function Brand({
  dark,
  icon = false,
}: {
  dark?: boolean;
  icon?: boolean;
}) {
  return (
    <Link href="/" aria-label="Sluice home" className="brand">
      <BrandMark dark={dark} icon={icon} />
    </Link>
  );
}
