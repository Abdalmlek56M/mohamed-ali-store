import OpenGraphImage from "@/lib/seo/share-image";

// Keep the existing public URL and render once. The locale layout supplies metadataBase
// and declares this image explicitly, after the public origin is known.
export const dynamic = "force-static";

export function GET() {
  return OpenGraphImage();
}
