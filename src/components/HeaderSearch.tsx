import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Search, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatPrice } from "@/lib/currency";
import { getArtworks } from "@/lib/wix";

export function HeaderSearch() {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Search artworks"
          className="grid size-11 shrink-0 cursor-pointer place-items-center text-accent transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:size-12"
        >
          <Search aria-hidden="true" className="size-6" strokeWidth={1.7} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Artwork search"
        align="end"
        collisionPadding={12}
        sideOffset={12}
        className="flex max-h-(--radix-popover-content-available-height) w-[min(26rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-none border-border bg-background p-3 text-foreground shadow-xl sm:p-4"
      >
        {open && <SearchResults close={() => setOpen(false)} />}
      </PopoverContent>
    </Popover>
  );
}

function SearchResults({ close }: { close: () => void }) {
  const [query, setQuery] = useState("");
  const searchText = query.trim().toLowerCase();
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["artwork-search-catalog"],
    queryFn: () => getArtworks({ throwOnError: true }),
    enabled: Boolean(searchText),
    staleTime: 30_000,
    retry: false,
  });

  const terms = searchText.split(/\s+/);
  const results = searchText ? (data ?? []).filter((artwork) => {
    const searchable = `${artwork.title} ${artwork.reference} ${artwork.medium}`.toLowerCase();
    return terms.every((term) => searchable.includes(term));
  }) : [];

  let status = "Search by artwork name, item number, or medium.";
  if (searchText) {
    if (isPending) status = "Searching artworks…";
    else if (isError && !data) status = "Artwork search is temporarily unavailable.";
    else if (results.length === 0) status = "No matching artworks.";
    else status = `${results.length} ${results.length === 1 ? "artwork" : "artworks"} found`;
  }

  return (
    <>
      <div className="flex shrink-0 items-center gap-2">
        <input
          type="search"
          aria-label="Search artworks"
          placeholder="Search artworks…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-11 min-w-0 flex-1 border border-border bg-muted/50 px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
        />
        <button type="button" aria-label="Close search" onClick={close} className="grid size-11 shrink-0 cursor-pointer place-items-center text-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent">
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      <p role="status" className="mt-3 shrink-0 px-1 text-xs text-muted-foreground">{status}</p>
      {searchText && isError && !data && (
        <button type="button" onClick={() => void refetch()} className="mt-2 self-start px-1 py-2 text-sm text-accent underline">Try again</button>
      )}
      {results.length > 0 && (
        <ul
          aria-label="Search results"
          className="mt-2 min-h-0 divide-y divide-border overflow-y-auto overscroll-contain [scrollbar-color:var(--color-primary)_var(--color-muted)] [scrollbar-width:thin]"
        >
          {results.map((artwork) => {
            const image = artwork.images[0];
            const price = formatPrice(artwork);

            return (
              <li key={artwork.slug}>
                <Link
                  to="/artwork/$slug"
                  params={{ slug: artwork.slug }}
                  onClick={close}
                  className="flex items-center gap-3 px-1 py-2 hover:bg-muted focus-visible:bg-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                >
                  <span className="size-12 shrink-0 bg-muted">
                    {image?.src && <img src={image.thumbnail || image.src} alt="" loading="lazy" className="size-full object-contain" />}
                  </span>
                  <span className="min-w-0 wrap-anywhere">
                    <span className="block text-sm">{artwork.title}</span>
                    {price && <span className="mt-1 block text-xs text-accent">{price}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
