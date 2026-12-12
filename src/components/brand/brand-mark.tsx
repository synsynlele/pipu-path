import Image from "next/image";
import Link from "next/link";

import { PIPUPATH_LOGO_DATA_URI } from "@/components/brand/brand-assets";

type BrandMarkProps = {
  compact?: boolean;
  href?: string | null;
  inverse?: boolean;
  className?: string;
};

export function BrandMark({
  compact = false,
  href = "/",
  inverse = false,
  className = "",
}: BrandMarkProps) {
  const titleTone = inverse ? "text-white" : "text-foreground";
  const subtitleTone = inverse ? "text-blue-100" : "text-muted";

  const classNames = `inline-flex min-w-0 items-center gap-2.5 rounded-xl ${className}`;
  const contents = (
    <>
      <span
        aria-hidden="true"
        className="relative grid size-10 shrink-0 place-items-center"
      >
        <Image
          src={PIPUPATH_LOGO_DATA_URI}
          alt=""
          width={96}
          height={96}
          unoptimized
          priority
          className="size-10 object-contain"
        />
      </span>
      {!compact && (
        <span className="min-w-0 leading-none">
          <span
            className={`${titleTone} block text-sm font-bold tracking-[0.02em]`}
          >
            PipuPath
          </span>
          <span
            className={`pp-brand-subtitle ${subtitleTone} mt-1 block text-[0.65rem] leading-none font-medium tracking-[0.035em] whitespace-nowrap`}
          >
            Build a Better World
          </span>
        </span>
      )}
    </>
  );
  return href === null ? (
    <span className={classNames}>{contents}</span>
  ) : (
    <Link href={href} className={classNames} aria-label="PipuPath home">
      {contents}
    </Link>
  );
}
