import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, rootRouteId, RouterProvider } from "@tanstack/react-router";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { routeTree } from "@/routeTree.gen";

const wix = vi.hoisted(() => ({
  isConfigured: vi.fn(() => false),
  getCollection: vi.fn(),
  getCollectionBySlug: vi.fn(),
  findCollections: vi.fn(),
  fetchWithAuth: vi.fn(async (..._args: Parameters<typeof fetch>) => new Response('{"categories":[]}')),
  findProducts: vi.fn(),
  queryProductVariants: vi.fn(),
  addToCurrentCart: vi.fn(),
  removeLineItemsFromCurrentCart: vi.fn(),
  getCurrentCart: vi.fn(async () => ({ lineItems: [] as unknown[] })),
  createCheckoutFromCurrentCart: vi.fn(),
  createRedirectSession: vi.fn(),
}));

vi.mock("@/lib/wix/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/wix/client")>();
  const query = {
    eq: () => query,
    hasSome: () => query,
    descending: () => query,
    limit: () => query,
    find: wix.findProducts,
  };
  return {
    ...actual,
    isWixConfigured: wix.isConfigured,
    ensureVisitorTokens: vi.fn(async () => undefined),
    wixClient: {
      ...actual.wixClient,
      fetchWithAuth: wix.fetchWithAuth,
      products: { queryProducts: () => query, queryProductVariants: wix.queryProductVariants },
      items: { query: () => ({ limit: () => ({ find: async () => ({ items: [] }) }) }) },
      currentCart: {
        ...actual.wixClient.currentCart,
        getCurrentCart: wix.getCurrentCart,
        addToCurrentCart: wix.addToCurrentCart,
        removeLineItemsFromCurrentCart: wix.removeLineItemsFromCurrentCart,
        createCheckoutFromCurrentCart: wix.createCheckoutFromCurrentCart,
      },
      redirects: { createRedirectSession: wix.createRedirectSession },
      collections: {
        getCollection: wix.getCollection,
        getCollectionBySlug: wix.getCollectionBySlug,
        queryCollections: () => ({ limit: () => ({ find: wix.findCollections }) }),
      },
    },
  };
});

describe("App routing", () => {
  afterEach(() => {
    wix.isConfigured.mockReturnValue(false);
    wix.fetchWithAuth.mockReset();
  });

  it("searches published artworks across catalog pages from the header and opens a result", async () => {
    const match = { slug: "pocket-mouse", name: "Pocket Mouse", sku: "MICE-42" };
    wix.isConfigured.mockReturnValue(true);
    wix.findCollections.mockResolvedValue({ items: [], hasNext: () => false });
    wix.findProducts.mockReset()
      .mockResolvedValueOnce({
        items: [{ slug: "private-mouse", name: "Private Mouse", sku: match.sku, visible: false }],
        hasNext: () => true,
        next: async () => ({ items: [match], hasNext: () => false }),
      })
      .mockResolvedValue({ items: [match], hasNext: () => false });

    const history = createMemoryHistory({ initialEntries: ["/"] });
    const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
    render(<RouterProvider router={router} />);

    const button = await screen.findByRole("button", { name: "Search artworks" });
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    fireEvent.click(button);
    const input = await screen.findByRole("searchbox", { name: "Search artworks" });
    expect(input).toHaveFocus();
    expect(wix.findProducts).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "  mice-42 " } });
    expect(await screen.findByRole("link", { name: match.name })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Private Mouse" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 artwork found");

    fireEvent.change(input, { target: { value: "unknown item" } });
    expect(screen.getByRole("status")).toHaveTextContent("No matching artworks");
    fireEvent.change(input, { target: { value: "mouse pocket" } });
    const result = screen.getByRole("link", { name: match.name });
    expect(result).toHaveAttribute("href", "/artwork/pocket-mouse");
    fireEvent.click(result);
    expect(await screen.findByRole("heading", { name: match.name, level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it.each([
    { path: "/", name: "Bespoke enquiry" },
    { path: "/", name: "Contact us" },
    { path: "/collections/woodland", name: "Bespoke enquiry" },
    { path: "/artwork/woodland-art", name: "Bespoke enquiry", piece: "Woodland Art" },
    { path: "/artwork/woodland-art", name: "Acquire artwork", piece: "Woodland Art" },
  ])("opens the contact page directly from $name on $path", async ({ path, name, piece }) => {
    wix.isConfigured.mockReturnValue(true);
    wix.findCollections.mockResolvedValue({ items: [], hasNext: () => false });
    wix.getCollectionBySlug.mockResolvedValue({ collection: { slug: "woodland", name: "Woodland" } });
    wix.findProducts.mockResolvedValue({ items: [{ slug: "woodland-art", name: "Woodland Art" }], hasNext: () => false });
    const history = createMemoryHistory({ initialEntries: [path] });
    const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
    const { container } = render(<RouterProvider router={router} />);

    const main = within(await screen.findByRole("main"));
    const links = await main.findAllByRole("link", { name });
    if (name === "Contact us") expect(links).toHaveLength(1);
    for (const link of links) {
      const destination = new URL(link.getAttribute("href")!, window.location.origin);
      expect(destination.pathname).toBe("/contact");
      expect(destination.searchParams.get("piece")).toBe(piece ?? null);
    }
    fireEvent.click(links[0]!);

    expect(await screen.findByRole("heading", { name: "Prepare your enquiry" })).toBeInTheDocument();
    expect(history.location.pathname).toBe("/contact");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    if (piece) expect(container.querySelector('input[name="piece"]')).toHaveValue(piece);
  });

  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("links Atelier to the full catalog without fetching product cards for the homepage", async () => {
    const collection = { _id: "queen", slug: "the-queen-collection", name: "The Queen Collection" };
    wix.isConfigured.mockReturnValue(true);
    wix.findCollections.mockResolvedValue({ items: [collection], hasNext: () => false });
    wix.findProducts.mockClear().mockResolvedValue({ items: [{ slug: "gallery-work", name: "Gallery Work", collectionIds: [collection._id] }], hasNext: () => false });

    try {
      const history = createMemoryHistory({ initialEntries: ["/"] });
      const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
      render(<RouterProvider router={router} />);
      const selectedWorks = within(await screen.findByRole("region", { name: "From the Atelier" }));
      expect(selectedWorks.queryByRole("article")).not.toBeInTheDocument();
      expect(selectedWorks.getByText(/creative workspace or studio/)).toBeInTheDocument();
      const navigation = within(screen.getByRole("navigation", { name: "Main navigation" }));
      expect(navigation.getByRole("link", { name: "Bespoke enquiry" })).toHaveAttribute("href", "/contact");
      fireEvent.click(selectedWorks.getByRole("link", { name: "View all works" }));
      expect(await screen.findByRole("link", { name: "View Gallery Work" })).toBeInTheDocument();
      expect(history.location.pathname).toBe("/shop");
    } finally {
      wix.isConfigured.mockReturnValue(false);
    }
  });

  it("preserves the BDT price and re-enables checkout after a redirect, an error, or browser Back", async () => {
    const product = {
      _id: "7a407a0e-291f-4a01-9f33-018ef6678cb4",
      slug: "woodland-cart-test",
      name: "Woodland Cart Test",
      sku: "MUSH110",
      description: "<p>Handmade in the atelier.</p>",
      productType: "physical",
      stock: { inventoryStatus: "IN_STOCK" },
      priceData: { price: 280, discountedPrice: 280, currency: "BDT" },
      priceRange: { minValue: 280, maxValue: 350 },
    };
    wix.isConfigured.mockReturnValue(true);
    wix.findProducts.mockResolvedValue({ items: [product], hasNext: () => false });
    const serverCart = { currency: "BDT", lineItems: [{ _id: "cart-line", catalogReference: { catalogItemId: product._id }, price: { amount: "280" } }] };
    wix.addToCurrentCart.mockReset().mockResolvedValue({ cart: serverCart });
    wix.removeLineItemsFromCurrentCart.mockResolvedValue({});

    const history = createMemoryHistory({ initialEntries: [`/artwork/${product.slug}`] });
    const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
    const { container } = render(<RouterProvider router={router} />);
    await screen.findByRole("heading", { name: product.name });
    const details = within(container.querySelector("main aside")!);
    expect(details.getByText(/BDT\s*280/)).toBeInTheDocument();
    expect(details.getByText("MUSH110")).toBeInTheDocument();
    expect(details.getByText("Physical")).toBeInTheDocument();
    expect(details.getByText("Handmade in the atelier.")).toBeInTheDocument();
    expect(details.queryByText(/Regular price|Variant prices|Package dimensions|Quantity in stock|Net quantity|Weight/)).not.toBeInTheDocument();
    fireEvent.click(details.getByRole("button", { name: "Add to cart" }));

    const drawer = within(await screen.findByRole("dialog"));
    expect(drawer.getByText(product.name)).toBeInTheDocument();
    expect(drawer.getByText(/BDT\s*280/)).toBeInTheDocument();
    expect(wix.addToCurrentCart).toHaveBeenCalledTimes(1);
    expect(wix.addToCurrentCart).toHaveBeenCalledWith({
      lineItems: [{ quantity: 1, catalogReference: { appId: "215238eb-22a5-4c36-9e7b-e7c08025e04e", catalogItemId: product._id } }],
    });
    fireEvent.click(drawer.getByRole("link", { name: "Review your selection" }));
    const checkoutButton = await screen.findByRole("button", { name: "Proceed to secure checkout" });
    expect(checkoutButton).toBeEnabled();
    expect(screen.getByText("Subtotal (BDT)")).toBeInTheDocument();

    wix.getCurrentCart.mockResolvedValue(serverCart);
    wix.createCheckoutFromCurrentCart.mockResolvedValue({ checkoutId: "checkout" });
    wix.createRedirectSession.mockResolvedValueOnce({ redirectSession: { fullUrl: "#wix-checkout-test" } });
    fireEvent.click(checkoutButton);
    expect(checkoutButton).toBeDisabled();
    expect(await screen.findByRole("button", { name: "Proceed to secure checkout" })).toBeEnabled();
    expect(wix.createRedirectSession).toHaveBeenCalledTimes(1);

    wix.createRedirectSession.mockResolvedValueOnce({});
    fireEvent.click(checkoutButton);
    expect(await screen.findByRole("alert")).toHaveTextContent("No redirect URL returned by Wix Headless.");
    expect(checkoutButton).toBeEnabled();

    let finishCheckout: (result: { checkoutId: string }) => void = () => {};
    wix.createCheckoutFromCurrentCart.mockReturnValueOnce(new Promise((resolve) => { finishCheckout = resolve; }));
    fireEvent.click(checkoutButton);
    expect(checkoutButton).toBeDisabled();
    const pageShow = new Event("pageshow");
    Object.defineProperty(pageShow, "persisted", { value: true });
    fireEvent(window, pageShow);
    expect(checkoutButton).toBeEnabled();
    wix.createRedirectSession.mockResolvedValueOnce({ redirectSession: { fullUrl: "#wix-checkout-test" } });
    await act(async () => finishCheckout({ checkoutId: "checkout" }));

    fireEvent.click(screen.getByRole("button", { name: /Remove/ }));
    expect(await screen.findByText("Your gallery awaits.")).toBeInTheDocument();
    wix.getCurrentCart.mockResolvedValue({ lineItems: [] });
    window.history.replaceState(null, "", window.location.pathname);
  });

  it("redirects old artist page links and preserves the query and anchor", async () => {
    const history = createMemoryHistory({ initialEntries: ["/about-creators?ref=menu#alba"] });
    const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });

    await router.load();

    expect(history.location.href).toBe("/about-the-artists?ref=menu#alba");
    expect(router.state.matches.at(-1)?.routeId).toBe("/about-the-artists");
  });

  it("links back to the artwork's collection in the shop and redirects old collection ID URLs", async () => {
    const collection = {
      _id: "e738e81b-f55f-4be8-913d-afad868a2d15",
      slug: "the-mushroom-woodlands-1",
      name: "The Mushroom Woodlands",
    };
    wix.isConfigured.mockReturnValue(true);
    wix.findCollections.mockResolvedValue({ items: [collection], hasNext: () => false });
    wix.getCollection.mockResolvedValue(collection);
    wix.getCollectionBySlug.mockClear().mockResolvedValue({ collection });
    wix.findProducts.mockResolvedValue({
      items: [{ slug: "mush-30", name: "MUSH-30", collectionIds: [collection._id] }],
      hasNext: () => false,
    });

    try {
      const collectionPath = `/collections/${collection.slug}`;
      const history = createMemoryHistory({ initialEntries: ["/artwork/mush-30"] });
      const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
      render(<RouterProvider router={router} />);

      const backLink = await screen.findByRole("link", { name: "The Mushroom Woodland" });
      expect(backLink).toHaveAttribute("href", `/shop?collection=${collection.slug}`);
      fireEvent.click(backLink);
      expect(await screen.findByRole("button", { name: "The Mushroom Woodland" })).toHaveAttribute("aria-pressed", "true");
      expect(history.location.href).toBe(`/shop?collection=${collection.slug}`);
      const navigation = within(screen.getByRole("navigation", { name: "Main navigation" }));
      expect(navigation.getByRole("link", { name: "Collections" })).toHaveAttribute("aria-current", "page");
      fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
      const mobileNavigation = within(screen.getByRole("navigation", { name: "Mobile navigation" }));
      expect(mobileNavigation.getByRole("link", { name: /Collections/ })).toHaveAttribute("aria-current", "page");

      const oldHistory = createMemoryHistory({ initialEntries: [`/collections/${collection._id}?ref=gallery#works`] });
      const oldRouter = createRouter({ routeTree, history: oldHistory, context: { queryClient: new QueryClient() } });
      await oldRouter.load();
      expect(oldHistory.location.href).toBe(`${collectionPath}?ref=gallery#works`);
    } finally {
      wix.isConfigured.mockReturnValue(false);
    }
  });

  it.each(["/shop", "/collections/the-mushroom-woodlands-1"])("orders Mushroom works by item number on %s", async (path) => {
    const collection = {
      _id: "e738e81b-f55f-4be8-913d-afad868a2d15",
      slug: "the-mushroom-woodlands-1",
      name: "The Mushroom Woodlands",
    };
    wix.isConfigured.mockReturnValue(true);
    wix.findCollections.mockResolvedValue({ items: [collection], hasNext: () => false });
    wix.getCollectionBySlug.mockResolvedValue({ collection });
    wix.findProducts.mockResolvedValue({
      items: [
        { slug: "mush-120", name: "MUSH-120" },
        { slug: "queen", name: "The Queen" },
        { slug: "mush-100", name: "MUSH-100" },
        { slug: "mush-40", name: "MUSH-40" },
        { slug: "mush-30", name: "The Bordeaux Countryside" },
      ].map((item) => ({ ...item, collectionIds: [collection._id] })),
      hasNext: () => false,
    });
    const history = createMemoryHistory({ initialEntries: [path] });
    const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
    render(<RouterProvider router={router} />);
    const links = await screen.findAllByRole("link", { name: /^View / });
    expect(links.map((link) => link.getAttribute("href")?.split("?")[0])).toEqual([
      "/artwork/mush-30", "/artwork/queen", "/artwork/mush-40", "/artwork/mush-100", "/artwork/mush-120",
    ]);
  });

  it("shows populated Wix product fields, extra prices and media names without extensions", async () => {
    wix.isConfigured.mockReturnValue(true);
    const productId = "5e1a40ed-c6f4-4951-80bd-b317d354ff31";
    wix.queryProductVariants.mockResolvedValue({
      variants: [
        { choices: { Size: "Small" }, variant: { priceData: { price: 175, currency: "USD" }, sku: "MUSH-S" }, stock: { trackQuantity: true, quantity: 0 } },
        { choices: { Size: "Large" }, variant: { priceData: { price: 275, discountedPrice: 225, currency: "USD" } } },
        { choices: { Size: "Hidden" }, variant: { visible: false, priceData: { price: 900, currency: "USD" } } },
      ],
      totalResults: 3,
    });
    wix.findProducts.mockResolvedValue({
      items: [{
        _id: productId,
        slug: "mush-30",
        name: "MUSH-30",
        description: '<p><span style="font-weight: 700">Handmade &amp; embroidered.</span></p><p>Merino wool.</p>',
        sku: "MUSH-SKU-30",
        brand: "Woodland Atelier",
        ribbon: "New arrival",
        priceData: { price: 250, discountedPrice: 200, currency: "USD", pricePerUnit: 40 },
        pricePerUnitData: { totalQuantity: 500, totalMeasurementUnit: "G", baseQuantity: 100, baseMeasurementUnit: "G" },
        packageDimensions: { length: "30", width: "20", unit: "CM" },
        stock: { inventoryStatus: "IN_STOCK" },
        additionalInfoSections: [{ title: "Care", description: '<ul><li>Keep dry.</li></ul><p><a href="javascript:alert(1)">Care guide</a></p>' }],
        manageVariants: true,
        productOptions: [{ name: "Size", choices: [{ description: "Small" }, { description: "Large" }, { description: "Hidden", visible: false }] }],
        customTextFields: [{ title: "Gift message", mandatory: true, maxLength: 50 }],
        media: {
          items: [
            { title: "1-20261208_132008", image: { url: "https://static.wixstatic.com/media/front.jpg", width: 1200, height: 1600, altText: "1-20261208_132008.JPG" } },
            { image: { url: "https://static.wixstatic.com/media/Mushroom%20Side.png" } },
            { title: "Studio Walkthrough.mp4", video: { files: [{ url: "https://video.wixstatic.com/studio.mp4" }] } },
          ],
        },
      }],
    });

    try {
      const history = createMemoryHistory({ initialEntries: ["/artwork/mush-30"] });
      const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
      const { container } = render(<RouterProvider router={router} />);

      expect(await screen.findByRole("heading", { name: "MUSH-30" })).toBeInTheDocument();
      expect(screen.getByText("$200")).toBeInTheDocument();
      expect(screen.getByText("$250").closest("s")).toBeInTheDocument();
      expect(screen.getByText("$40 / 100 g")).toBeInTheDocument();
      expect(screen.getByText("500 g")).toBeInTheDocument();
      expect(screen.getByText("L 30 cm × W 20 cm")).toBeInTheDocument();
      expect(wix.queryProductVariants).toHaveBeenCalledWith(productId, { paging: { limit: 100, offset: 0 } });
      expect(screen.getByText("Variant prices $175–$225")).toBeInTheDocument();
      expect(screen.getByText("$275")).toBeInTheDocument();
      expect(screen.getByText("MUSH-S")).toBeInTheDocument();
      expect(screen.getByText("Out of stock")).toBeInTheDocument();
      expect(within(screen.getByRole("main")).queryByText("Quantity in stock")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Open shopping cart with 0 items" })).toHaveTextContent("0");
      expect(screen.queryByText(/\$900|Size: Hidden/)).not.toBeInTheDocument();
      const description = within(screen.getByRole("region", { name: "About this work" }));
      expect(description.getByText("Handmade & embroidered.").tagName).toBe("STRONG");
      expect(description.getByText("Merino wool.").tagName).toBe("P");
      expect(screen.getByText("Woodland Atelier")).toBeInTheDocument();
      expect(screen.getByText("MUSH-SKU-30")).toBeInTheDocument();
      expect(screen.getByText("In stock")).toBeInTheDocument();
      expect(screen.getByText("New arrival")).toBeInTheDocument();
      expect(screen.getByText("Keep dry.").tagName).toBe("LI");
      expect(screen.getByText("Care guide").closest("a")).toBeNull();
      expect(screen.getByText("Small, Large")).toBeInTheDocument();
      expect(screen.getByText("Gift message")).toBeInTheDocument();
      expect(screen.getByText(/Up to 50 characters/)).toBeInTheDocument();
      const images = screen.getAllByRole("img", { name: "MUSH-30" });
      expect(images.map((image) => image.getAttribute("src"))).toEqual([
        "https://static.wixstatic.com/media/front.jpg",
        "https://static.wixstatic.com/media/Mushroom%20Side.png",
      ]);
      const cover = images[0]!;
      expect(cover).toHaveAttribute("fetchpriority", "high");
      const figure = cover.closest("figure")!;
      expect(figure.querySelector<HTMLDivElement>(":scope > div")?.style.aspectRatio).toBe("1200 / 1600");
      expect(container.querySelector("figure figcaption")).toBeNull();
      expect(screen.queryByText(/20261208_132008|Mushroom Side|Studio Walkthrough/i)).not.toBeInTheDocument();
      const videoPreview = screen.getByRole("button", { name: "Open video: Video 3" });
      const inlineVideo = videoPreview.querySelector("video")!;
      expect(inlineVideo).toHaveAttribute("src", "https://video.wixstatic.com/studio.mp4");
      expect(inlineVideo).toHaveProperty("muted", true);
      expect(inlineVideo).not.toHaveAttribute("controls");
      expect(container.querySelectorAll("video")).toHaveLength(1);
      expect(screen.queryByText(/View \d+ \/ \d+/)).not.toBeInTheDocument();

      const thumbnails = within(screen.getByRole("group", { name: "Artwork media navigation" }));
      expect(thumbnails.getByText("2 photos · 1 video")).toBeInTheDocument();
      const firstThumbnail = thumbnails.getByRole("button", { name: "Show image 1" });
      const sideThumbnail = thumbnails.getByRole("button", { name: "Show image 2" });
      expect(within(sideThumbnail).getByAltText("")).toHaveAttribute("src", "https://static.wixstatic.com/media/Mushroom%20Side.png");
      expect(firstThumbnail).toHaveAttribute("aria-current", "true");

      const gallery = figure.parentElement!;
      const scrollTo = vi.fn();
      Object.defineProperties(gallery, {
        clientWidth: { value: 280 },
        scrollTo: { value: scrollTo },
      });
      fireEvent.click(sideThumbnail);
      expect(scrollTo).toHaveBeenCalledWith({ left: 280 });
      expect(sideThumbnail).toHaveAttribute("aria-current", "true");

      fireEvent.scroll(gallery, { target: { scrollLeft: 0 } });
      expect(firstThumbnail).toHaveAttribute("aria-current", "true");

      fireEvent.click(cover);
      const frontPreview = await screen.findByRole("dialog", { name: "Image 1" });
      const previewImage = within(frontPreview).getByRole("img");
      expect(previewImage).toHaveAttribute("src", "https://static.wixstatic.com/media/front.jpg");
      const zoomOut = within(frontPreview).getByRole("button", { name: "Zoom out" });
      expect(zoomOut).toBeDisabled();
      fireEvent.click(within(frontPreview).getByRole("button", { name: "Zoom in" }));
      expect(previewImage).toHaveStyle({ transform: "translate(0px, 0px) scale(1.5)" });
      fireEvent.click(zoomOut);
      expect(previewImage).toHaveStyle({ transform: "translate(0px, 0px) scale(1)" });
      fireEvent.click(within(frontPreview).getByRole("button", { name: "Close" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "View full image 2" }));
      const sidePreview = await screen.findByRole("dialog", { name: "Image 2" });
      expect(within(sidePreview).getByRole("img")).toHaveAttribute("src", "https://static.wixstatic.com/media/Mushroom%20Side.png");
      fireEvent.keyDown(sidePreview, { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      fireEvent.click(videoPreview);
      const videoDialog = await screen.findByRole("dialog", { name: "Video 3" });
      const videoPlayer = videoDialog.querySelector("video")!;
      expect(videoPlayer).toHaveAttribute("src", inlineVideo.getAttribute("src"));
      expect(videoPlayer).toHaveAttribute("autoplay");
      expect(within(videoDialog).getByRole("status")).toHaveTextContent("Loading video");
      fireEvent.canPlay(videoPlayer);
      expect(within(videoDialog).queryByRole("status")).not.toBeInTheDocument();
      fireEvent.play(videoPlayer);
      const controls = within(within(videoDialog).getByRole("group", { name: "Video controls" }));
      expect(controls.getByRole("button", { name: "Pause video" })).toBeEnabled();
      Object.defineProperty(videoPlayer, "duration", { value: 39 });
      fireEvent.durationChange(videoPlayer);
      fireEvent.change(controls.getByRole("slider", { name: "Seek" }), { target: { value: "15" } });
      expect(videoPlayer.currentTime).toBe(15);
      expect(controls.getByText("0:15 / 0:39")).toBeInTheDocument();
      fireEvent.click(controls.getByRole("button", { name: "Unmute video" }));
      expect(videoPlayer.muted).toBe(false);
      fireEvent.click(within(videoDialog).getByRole("button", { name: "Close" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      wix.isConfigured.mockReturnValue(false);
    }
  });

  it.each([
    { quantity: 0, label: "Out of stock" },
    { quantity: 1, label: "One of One" },
    { quantity: 3, label: "In stock" },
  ])("shows $label for tracked stock of $quantity", async ({ quantity, label }) => {
    wix.isConfigured.mockReturnValue(true);
    wix.findProducts.mockResolvedValue({ items: [{
      slug: "stock-example",
      name: "Stock Example",
      stock: { trackInventory: true, quantity, inventoryStatus: quantity ? "IN_STOCK" : "OUT_OF_STOCK" },
    }] });
    const history = createMemoryHistory({ initialEntries: ["/artwork/stock-example"] });
    const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
    render(<RouterProvider router={router} />);

    const availability = await screen.findByText("Availability");
    expect(availability.nextElementSibling).toHaveTextContent(label);

    const quantityLabel = screen.queryByText("Quantity in stock");
    if (quantity > 1) {
      expect(quantityLabel?.nextElementSibling).toHaveTextContent(String(quantity));
    } else {
      expect(quantityLabel).not.toBeInTheDocument();
    }
  });

  it("keeps Wix description text and line breaks while compacting artwork specifications", async () => {
    wix.isConfigured.mockReturnValue(true);
    wix.findCollections.mockResolvedValue({ items: [], hasNext: () => false });
    wix.findProducts.mockResolvedValue({ items: [{
      slug: "fear-of-flowers",
      name: "Fear of Flowers",
      description: "<p>Original <em>Wix description</em>.</p><p>TITLE: “FEAR OF FLOWERS”<br />ARTIST: Zev R. Amore<br />MEDIUM: Acrylic on Canvas<br />CIRCA: 2019</p>",
    }] });
    const history = createMemoryHistory({ initialEntries: ["/artwork/fear-of-flowers"] });
    const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
    render(<RouterProvider router={router} />);

    expect(await screen.findByRole("heading", { name: "Fear of Flowers" })).toBeInTheDocument();
    const copy = within(screen.getByRole("region", { name: "About this work" }));
    expect(copy.getByText("Wix description").tagName).toBe("EM");
    const details = copy.getByText(/ARTIST: Zev R. Amore/);
    expect(details).toHaveAttribute("data-artwork-detail");
    expect(details.querySelectorAll("br")).toHaveLength(3);
    expect(details).toHaveTextContent("CIRCA: 2019");

    wix.findProducts.mockResolvedValue({ items: [{
      slug: "another-painting",
      name: "Another Painting",
      description: "<div><p>First paragraph.</p><p>Second paragraph.</p><p>TITLE: Another Painting</p><p>&nbsp;<br></p><p>MEDIUM: Oil</p><p>SIGNED AND DATED BY THE ARTIST</p></div>",
    }] });
    await act(() => router.navigate({ to: "/artwork/$slug", params: { slug: "another-painting" } }));
    const otherCopy = within(screen.getByRole("region", { name: "About this work" }));
    expect(otherCopy.getByText("Second paragraph.")).not.toHaveAttribute("data-artwork-detail");
    const title = otherCopy.getByText("TITLE: Another Painting");
    const medium = otherCopy.getByText("MEDIUM: Oil");
    expect(title.nextElementSibling).toBe(medium);
    expect(medium).toHaveAttribute("data-artwork-detail");
    expect(otherCopy.getByText("SIGNED AND DATED BY THE ARTIST")).toHaveAttribute("data-artwork-detail");
  });

  it.each([
    { path: "/shop", status: "Loading shop", heading: /Singular works/ },
    { path: "/collections/the-mushroom-woodlands-1", status: "Loading collection", heading: /The Mushroom Woodland$/ },
    { path: "/artwork/mush-80", status: "Loading artwork", heading: /MUSH-80/ },
  ])("shows a loading placeholder while $path waits for Wix", async ({ path, status, heading }) => {
    let finishProducts!: () => void;
    const products = new Promise((resolve) => {
      finishProducts = () => resolve({
        items: [{ slug: "mush-80", name: "MUSH-80" }],
        hasNext: () => false,
      });
    });
    wix.isConfigured.mockReturnValue(true);
    wix.findCollections.mockResolvedValue({ items: [], hasNext: () => false });
    wix.getCollectionBySlug.mockResolvedValue({
      collection: {
        _id: "e738e81b-f55f-4be8-913d-afad868a2d15",
        slug: "the-mushroom-woodlands-1",
        name: "The Mushroom Woodlands",
      },
    });
    wix.findProducts.mockReturnValueOnce(products);

    try {
      const history = createMemoryHistory({ initialEntries: [path] });
      const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
      render(<RouterProvider router={router} />);
      expect(await screen.findByText(status)).toBeInTheDocument();

      finishProducts();
      expect(await screen.findByRole("heading", { name: heading, level: 1 })).toBeInTheDocument();
      expect(screen.queryByText(status)).not.toBeInTheDocument();
    } finally {
      finishProducts();
      wix.isConfigured.mockReturnValue(false);
    }
  });

  it.each(["/shop", "/collections/the-queen-collection"])("uses the saved Wix product arrangement on %s", async (path) => {
    const collection = { _id: "queen", slug: "the-queen-collection", name: "The Queen Collection" };
    const ranchera = { _id: "ranchera", slug: "ranchera", name: "Queen Ranchera", collectionIds: [collection._id] };
    const sarah = { _id: "sarah", slug: "sarah", name: "Sarah Luna", collectionIds: [collection._id] };
    const maddie = { _id: "maddie", slug: "maddie", name: "Queen Maddie - The Mad Hatter", collectionIds: [collection._id] };
    const hidden = { _id: "hidden", slug: "hidden", name: "Hidden work", collectionIds: [collection._id], visible: false };
    wix.isConfigured.mockReturnValue(true);
    wix.getCollectionBySlug.mockResolvedValue({ collection });
    wix.findCollections.mockResolvedValue({ items: [collection], hasNext: () => false });
    wix.findProducts.mockResolvedValue({ items: [ranchera, sarah, maddie, hidden], hasNext: () => false });
    wix.fetchWithAuth.mockImplementation(async (input, init) => {
      if (!String(input).endsWith("/list-items")) return Response.json({ categories: [] });
      const body = JSON.parse(init?.body as string);
      expect(body.useCategoryArrangement).toBe(true);
      return body.cursorPaging.cursor === "next"
        ? Response.json({ items: [maddie, ranchera].map(({ _id }) => ({ catalogItemId: _id })) })
        : Response.json({ items: [sarah, hidden].map(({ _id }) => ({ catalogItemId: _id })), pagingMetadata: { cursors: { next: "next" } } });
    });

    const history = createMemoryHistory({ initialEntries: [path] });
    const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
    render(<RouterProvider router={router} />);
    const orderRequests = () => wix.fetchWithAuth.mock.calls.filter(([url]) => String(url).endsWith("/list-items"));
    const artworkLinks = () => screen.getAllByRole("link", { name: /^View / }).map((link) => link.getAttribute("href")?.split("?")[0]);
    await screen.findByRole("link", { name: `View ${maddie.name}` });
    expect(orderRequests()).toHaveLength(2);
    if (path === "/shop") {
      expect(screen.getByRole("button", { name: collection.name })).toHaveAttribute("aria-pressed", "true");
      expect(screen.queryByRole("button", { name: "All works" })).not.toBeInTheDocument();
    }
    expect(artworkLinks()).toEqual(["/artwork/sarah", "/artwork/maddie", "/artwork/ranchera"]);
    expect(orderRequests()).toHaveLength(2);
  });

  it.each(["/", "/shop"])("follows Wix category positions and refreshes them on %s", async (path) => {
    const queen = { _id: "queen", slug: "the-queen-collection", name: "The Queen Collection" };
    const court = { _id: "court", slug: "the-queens-court", name: "The Queen's Court" };
    const paint = { _id: "paint", slug: "untitled-6", name: "A Paradox in Paint" };
    const body = { _id: "body", slug: "untitled-5", name: "Our Body of Work" };
    wix.isConfigured.mockReturnValue(true);
    wix.findCollections.mockResolvedValue({
      items: [body, court, paint, queen],
      hasNext: () => false,
    });
    wix.findProducts.mockResolvedValue({ items: [], hasNext: () => false });
    wix.fetchWithAuth
      .mockResolvedValueOnce(Response.json({
        categories: [
          { id: court._id, parentCategory: { index: 3 }, createdDate: "2026-11-23T08:16:17Z" },
          { id: body._id, parentCategory: { index: 7 }, createdDate: "2026-11-24T08:58:46Z" },
        ],
        pagingMetadata: { cursors: { next: "next-page" } },
      }))
      .mockResolvedValueOnce(Response.json({
        categories: [
          { id: paint._id, parentCategory: { index: 6 }, createdDate: "2026-11-24T08:58:53Z" },
          { id: queen._id, parentCategory: { index: 3 }, createdDate: "2026-11-23T08:16:04Z" },
        ],
      }));

    const history = createMemoryHistory({ initialEntries: [path] });
    const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
    await router.load();
    render(<RouterProvider router={router} />);

    const region = await screen.findByRole("region", {
      name: path === "/" ? /step into our enchanted worlds/i : "Gallery filters",
    });
    const categoryNames = () => (
      path === "/"
        ? within(region).getAllByRole("heading", { level: 3 })
        : within(region).getAllByRole("button")
    ).map((element) => element.textContent);

    expect(categoryNames()).toEqual([queen.name, court.name, paint.name, body.name]);
    expect(JSON.parse(wix.fetchWithAuth.mock.calls[1]![1]!.body as string).query.cursorPaging).toEqual(
      { cursor: "next-page" },
    );

    const newCategory = { _id: "new", slug: "new-collection", name: "New collection" };
    const renamed = { ...queen, name: "Renamed collection" };
    wix.findCollections.mockResolvedValue({
      items: [renamed, newCategory, body, paint],
      hasNext: () => false,
    });
    wix.fetchWithAuth.mockResolvedValueOnce(Response.json({
      categories: [
        { id: renamed._id, parentCategory: { index: 8 } },
        { id: paint._id, parentCategory: { index: 6 } },
        { id: newCategory._id, parentCategory: { id: body._id, index: 1 } },
        { id: body._id, parentCategory: { index: 2 } },
      ],
    }));

    await act(() => router.invalidate({ sync: true }));
    expect(categoryNames()).toEqual(path === "/shop"
      ? [renamed.name, body.name, newCategory.name, paint.name]
      : [body.name, newCategory.name, paint.name, renamed.name]);
  });

  it.each(["/shop", "/collections/the-mushroom-woodlands-1"])("loads the hover image and opens artwork details when the card image is clicked on %s", async (path) => {
    const queen = { _id: "e738e81b-f55f-4be8-913d-afad868a2d16", slug: "the-queen-collection", name: "The Queen Collection" };
    const collection = { _id: "e738e81b-f55f-4be8-913d-afad868a2d15", slug: "the-mushroom-woodlands-1", name: "The Mushroom Woodland" };
    const cover = "https://static.wixstatic.com/media/cover.jpg";
    const preview = "https://static.wixstatic.com/media/preview.jpg";
    wix.isConfigured.mockReturnValue(true);
    wix.findCollections.mockResolvedValue({ items: [queen, collection], hasNext: () => false });
    wix.getCollection.mockImplementation(async (id) => id === queen._id ? queen : collection);
    wix.getCollectionBySlug.mockResolvedValue({ collection });
    wix.findProducts.mockResolvedValue({
      items: [{
        slug: "hover-art",
        name: "Hover artwork",
        collectionIds: [queen._id, collection._id],
        media: { items: [cover, cover, preview].map((url) => ({ image: { url } })) },
      }],
      hasNext: () => false,
    });

    try {
      const history = createMemoryHistory({ initialEntries: [path === "/shop" ? `/shop?collection=${collection.slug}` : path] });
      const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
      render(<RouterProvider router={router} />);

      const card = await screen.findByRole("link", { name: "View Hover artwork" });
      const hoverImage = card.querySelector('img[aria-hidden="true"]');
      expect(hoverImage).toHaveAttribute("src", preview);
      expect(hoverImage).not.toHaveClass("group-hover:opacity-100");
      fireEvent.load(hoverImage!);
      expect(hoverImage).toHaveClass("group-hover:opacity-100");
      expect(card).toHaveAttribute("href", `/artwork/hover-art?collection=${collection.slug}`);
      fireEvent.click(within(card).getByRole("img"));
      expect(await screen.findByRole("heading", { name: "Hover artwork", level: 1 })).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(history.location.pathname).toBe("/artwork/hover-art");
      fireEvent.click(screen.getByRole("link", { name: collection.name }));
      expect(await screen.findByRole("button", { name: collection.name })).toHaveAttribute("aria-pressed", "true");
      expect(history.location.href).toBe(`/shop?collection=${collection.slug}`);

      if (path.startsWith("/collections/")) {
        await act(() => router.navigate({ to: "/collections/$slug", params: { slug: collection.slug } }));
        fireEvent.click(screen.getByRole("link", { name: "All collections" }));
        expect(await screen.findByRole("button", { name: collection.name })).toHaveAttribute("aria-pressed", "true");
        expect(history.location.href).toBe(`/shop?collection=${collection.slug}`);
      }
    } finally {
      wix.isConfigured.mockReturnValue(false);
    }
  });

  it("filters the shop by Wix collection membership across catalog pages", async () => {
    const kingdom = { _id: "kingdom-id", slug: "the-queens-kingdom", name: "The Queen's Kingdom" };
    const woodlands = { _id: "woodlands-id", slug: "the-mushroom-woodlands-1", name: "The Mushroom Woodlands" };
    wix.isConfigured.mockReturnValue(true);
    wix.findCollections.mockResolvedValue({
      items: [kingdom],
      hasNext: () => true,
      next: async () => ({
        items: [woodlands, { _id: "hidden-id", slug: "hidden", name: "Hidden collection", visible: false }],
        hasNext: () => false,
      }),
    });
    wix.findProducts.mockResolvedValue({
      items: [{ slug: "queen-art", name: "Queen Artwork", collectionIds: [kingdom._id] }],
      hasNext: () => true,
      next: async () => ({
        items: [
          { slug: "mush-30", name: "MUSH-30", collectionIds: [kingdom._id, woodlands._id], priceData: { price: 230, currency: "BDT" } },
          { slug: "mush-31", name: "MUSH-31", collectionIds: [woodlands._id] },
        ],
        hasNext: () => false,
      }),
    });

    try {
      const history = createMemoryHistory({ initialEntries: ["/shop"] });
      const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
      render(<RouterProvider router={router} />);

      const woodlandsButton = await screen.findByRole("button", { name: "The Mushroom Woodland" });
      expect(screen.queryByRole("button", { name: "Hidden collection" })).not.toBeInTheDocument();
      const filters = within(screen.getByRole("region", { name: "Gallery filters" }));
      expect(filters.queryByText("Availability")).not.toBeInTheDocument();
      expect(filters.getAllByRole("button")).toHaveLength(2);

      fireEvent.click(woodlandsButton);
      const pricedCard = within(await screen.findByRole("link", { name: "View MUSH-30" }));
      const inquiryCard = within(await screen.findByRole("link", { name: "View MUSH-31" }));
      expect(woodlandsButton).toHaveAttribute("aria-pressed", "true");
      expect(pricedCard.getByRole("heading", { name: "MUSH-30" }).previousElementSibling).toHaveTextContent(/BDT\s*230/);
      expect(inquiryCard.queryByText(/280/)).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "View Queen Artwork" })).not.toBeInTheDocument();

      expect(screen.getByText("Showing 2 works")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: kingdom.name }));
      expect(await screen.findByRole("link", { name: "View Queen Artwork" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "View MUSH-30" })).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "View MUSH-31" })).not.toBeInTheDocument();

    } finally {
      wix.isConfigured.mockReturnValue(false);
    }
  });

  it("shows no demo products or collection options when Wix is unconfigured", async () => {
    const history = createMemoryHistory({ initialEntries: ["/shop"] });
    const router = createRouter({ routeTree, history, context: { queryClient: new QueryClient() } });
    render(<RouterProvider router={router} />);

    expect(await screen.findByText("Showing 0 works")).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    const filters = within(screen.getByRole("region", { name: "Gallery filters" }));
    expect(filters.queryByRole("button")).not.toBeInTheDocument();
  });
});
