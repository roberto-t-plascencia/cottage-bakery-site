import { apiClient } from "@/lib/apiClient";
import { bakeryToday } from "@/lib/cart";
import { bannerClosures, closureBannerText } from "@/lib/closures";

/**
 * The strip across the top of every page announcing upcoming closed
 * dates ("We're closed Dec 24–26 for Christmas…"). It appears two weeks
 * before a closure and disappears after its last day, with no one
 * having to remember to take it down. See docs/adr/0011-closed-dates.md.
 *
 * Cached for a minute (`revalidate`) rather than fetched per request,
 * so pages that are otherwise static stay static. A failed fetch shows
 * no banner instead of breaking every page on the site.
 */
export async function ClosureBanner() {
  let text: string | null = null;
  try {
    const closures = await apiClient.listClosures({ revalidate: 60 });
    text = closureBannerText(bannerClosures(closures, bakeryToday()));
  } catch {
    return null;
  }
  if (!text) return null;

  return (
    <div role="status" className="bg-brand-800 px-6 py-2 text-center text-sm text-white">
      {text}
    </div>
  );
}
