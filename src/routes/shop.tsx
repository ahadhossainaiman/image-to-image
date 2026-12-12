import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { getArtworks, getCategories, getCategoryProductOrder, orderArtworksByProductIds } from "@/lib/wix";
import { ArtCardGrid } from "@/components/ArtCardGrid";
import { CatalogLoading } from "@/components/CatalogLoading";
import { getPageHead } from "@/lib/seo";

export const Route = createFileRoute("/shop")({
  pendingComponent: () => <CatalogLoading page="shop" />,
  pendingMs: 160,
  pendingMinMs: 180,
  staleTime: 30_000,
  preloadStaleTime: 30_000,
  loader: async () => {
    const [artworks, categories] = await Promise.all([
      getArtworks(),
      getCategories(),
    ]);
    const populatedCollectionIds = new Set(artworks.flatMap((artwork) => artwork.wixCollectionIds ?? []));
    const productOrders = Object.fromEntries(await Promise.all(categories.flatMap(({ wixCollectionId }) =>
      wixCollectionId && populatedCollectionIds.has(wixCollectionId)
        ? [getCategoryProductOrder(wixCollectionId).then((ids) => [wixCollectionId, ids] as const)]
        : [],
    )));
    return { artworks, categories, productOrders };
  },
  head: () => getPageHead("/shop"),
  component: Shop,
});

function Shop() {
  const { artworks, categories, productOrders } = Route.useLoaderData();
  const [categorySlug, setCategorySlug] = useState<string | null>(null);
  const selectedCategory = categories.find((category) => category.slug === categorySlug);
  const collectionId = selectedCategory?.wixCollectionId;
  const productIds = collectionId ? productOrders[collectionId] : undefined;
  const filtered = useMemo(() => artworks.filter((artwork) => {
    if (!artwork.published) return false;
    if (selectedCategory) {
      const belongsToCollection = selectedCategory.wixCollectionId
        ? artwork.wixCollectionIds?.includes(selectedCategory.wixCollectionId)
        : artwork.category === selectedCategory.slug;
      if (!belongsToCollection) return false;
    }
    return true;
  }), [artworks, selectedCategory]);
  const ordered = useMemo(() => {
    if (selectedCategory) {
      return productIds?.length ? orderArtworksByProductIds(filtered, productIds) : filtered;
    }

    const flagshipIndex = filtered.findIndex(({ title }) => /^queen maddie\s*(?:[-–—]|$)/i.test(title.trim()));
    if (flagshipIndex <= 0) return filtered;

    return [filtered[flagshipIndex], ...filtered.slice(0, flagshipIndex), ...filtered.slice(flagshipIndex + 1)];
  }, [filtered, productIds, selectedCategory]);

  return (
    <div className="mx-auto max-w-[1500px] px-4 pt-8 pb-4 sm:px-10 md:pt-16 md:pb-16 lg:pt-24">
      <header className="grid gap-3 border-b border-border pb-5 md:gap-8 md:pb-12 xl:grid-cols-[minmax(0,1fr)_max-content] xl:items-end">
        <div>
          <p className="eyebrow text-[14px]">The gallery</p>
          <h1 className="mt-3 max-w-4xl text-[clamp(2.5rem,9vw,3.75rem)] leading-[.95] sm:text-7xl md:mt-5 lg:text-8xl xl:text-[clamp(4.5rem,6vw,6rem)]">Singular works,<br /><em className="text-accent">quietly extraordinary.</em></h1>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground md:leading-7">
          <span className="block">Explore every exquisite collection. You will find magic in every unique piece.</span>
          <span className="block">DISCOVER THE BEAUTY WITHIN™</span>
        </p>
      </header>

      <section className="glass-panel mt-4 p-3 sm:p-6 md:mt-10" aria-label="Gallery filters">
        <div className="flex items-center gap-3 border-b border-border pb-3 md:pb-5"><SlidersHorizontal className="h-4 w-4 text-primary" strokeWidth={1.2} /><p className="text-[10px] uppercase tracking-[.2em] text-muted-foreground">Curate your view</p></div>
        <div className="mt-3 w-full md:mt-5">
          <p className="mb-2 text-[9px] md:mb-3 uppercase tracking-[.2em] text-muted-foreground">By collection & medium</p>
          <div className="flex flex-wrap gap-2">
            <button className="filter-pill" data-active={!selectedCategory} aria-pressed={!selectedCategory} onClick={() => setCategorySlug(null)}>All works</button>
            {categories.map((item) => (
              <button
                key={item.slug}
                className="filter-pill min-w-0 max-w-full wrap-anywhere"
                data-active={selectedCategory === item}
                aria-pressed={selectedCategory === item}
                onClick={() => setCategorySlug(item.slug)}
              >
                {item.shortName}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="mt-5 flex md:mt-12 items-center justify-between">
        <p className="text-xs text-muted-foreground" aria-live="polite">Showing {filtered.length} {filtered.length === 1 ? "work" : "works"}</p>
        <p className="hidden text-[9px] uppercase tracking-[.2em] text-primary sm:block">Every artwork is one of one</p>
      </div>
      {ordered.length > 0 ? (
        <ArtCardGrid artworks={ordered} />
      ) : (
        <div className="glass-panel mt-3 px-3 py-8 text-center md:mt-8 md:py-24"><p className="font-display text-3xl sm:text-4xl">No works in this view</p><button className="btn-outline-art mt-4 sm:mt-7" onClick={() => setCategorySlug(null)}>Clear filters</button></div>
      )}
    </div>
  );
}
