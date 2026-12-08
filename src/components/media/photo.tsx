import Image, { type StaticImageData } from "next/image";
import { cn } from "@/lib/format";

/**
 * A cover photo that fills its (relatively positioned) container. A gradient sits
 * behind the image, so if the image ever fails to load the card still looks finished.
 */
export function Photo({
  src,
  alt,
  sizes,
  priority = false,
  className,
  overlay,
  zoom = false,
}: {
  src: StaticImageData;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  /** "bottom" darkens the lower part for white text; "full" darkens evenly. */
  overlay?: "bottom" | "full" | "left";
  /** Slight zoom on hover of the closest `.group`. */
  zoom?: boolean;
}) {
  return (
    <div className={cn("absolute inset-0 overflow-hidden bg-gradient-to-br from-ocean-200 via-brand-100 to-sun-100", className)}>
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        priority={priority}
        placeholder="blur"
        className={cn("object-cover", zoom && "transition-transform duration-500 ease-out group-hover:scale-105")}
      />
      {overlay === "bottom" && <div className="absolute inset-0 bg-gradient-to-t from-navy-900/80 via-navy-900/25 to-transparent" aria-hidden />}
      {overlay === "full" && <div className="absolute inset-0 bg-navy-900/45" aria-hidden />}
      {overlay === "left" && <div className="absolute inset-0 bg-gradient-to-r from-navy-900/85 via-navy-900/45 to-navy-900/10" aria-hidden />}
    </div>
  );
}
