# Thy House of Art

Thy House of Art is an online gallery and storefront for one-of-a-kind handmade angel and fairy sculptures, woodland pieces, and embroidered merino wool art. Collectors can browse collections, search for individual artworks, view artwork media and details, purchase through Wix Hosted Checkout, and enquire about bespoke commissions.

**Live website** · [thyhouseofart.com](https://thyhouseofart.com/)

## Technology

| Area | Tools |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Routing and data | TanStack Router, TanStack Query |
| UI | Tailwind CSS, Radix UI, Lucide |
| Commerce and content | Wix Headless, Wix Stores, Wix eCommerce, Wix Forms, Wix CMS |
| Quality checks | Vitest, Testing Library, ESLint, Prettier |

## Getting started

### Prerequisites

- Git and npm.
- Node.js 22.12 or later in the 22.x line, or Node.js 24 LTS.
- A Wix Headless OAuth Client ID for testing the catalog, checkout, or forms with Wix.

### Install dependencies

If you already have the repository open, run the commands from its root and start with `npm ci`.

```sh
git clone https://github.com/ahadhossainaiman/image-to-image.git
cd image-to-image
npm ci
```

### Configure the environment

Copy the template to an ignored local file.

| Shell | Command |
| --- | --- |
| PowerShell | `Copy-Item .env.example .env.local` |
| Bash or Zsh | `cp .env.example .env.local` |

Open `.env.local` and check the Wix client ID and canonical site URL. For local development against a separate Wix site, use that site's Headless Client ID. Leaving the ID blank lets you preview the site layout, and the catalog and search will have no Wix products to display.

```dotenv
VITE_WIX_CLIENT_ID=your_wix_headless_client_id
VITE_SITE_URL=https://thyhouseofart.com
```

### Start the local site

```sh
npm run dev
```

Open [localhost:8080](http://localhost:8080/). Restart Vite after changing environment variables.

## Environment reference

| Variable | Purpose |
| --- | --- |
| `VITE_WIX_CLIENT_ID` | Public Wix Headless OAuth Client ID for catalog, cart, checkout, forms, and CMS access. |
| `VITE_SITE_URL` | Canonical site origin for metadata and sitemap URLs. Defaults to `https://thyhouseofart.com`. |
| `VITE_WIX_ENQUIRY_FORM_ID` | Overrides the studio's default Enquiry Form. |
| `VITE_WIX_ENQUIRY_FIELD_TARGETS` | JSON mapping from app field names to Wix field targets. Required when switching to a different enquiry form. |
| `VITE_WIX_SUBSCRIBE_FORM_ID` | Overrides the default footer Subscribe Form. |
| `VITE_WIX_SUBSCRIBE_EMAIL_TARGET` | Email field target for the subscribe form. Defaults to `email`. |
| `VITE_WIX_SUBSCRIBE_CONSENT_TARGET` | Optional Wix Forms consent checkbox target for email marketing opt-in. |
| `VITE_GTM_CONTAINER_ID` | Google Tag Manager container override. Production defaults to `GTM-MQ3WSCZ9`. Set an empty value to disable GTM injection. |
| `VITE_META_PIXEL_ID` | Optional direct Meta Pixel PageView tracking. Leave it blank when the same Pixel is configured in GTM. |

Vite can expose `VITE_*` values to the browser. Store private Wix API keys and other credentials outside frontend environment variables and version control.

## Running the project

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm test` | Run the Vitest suite once. |
| `npm run test:watch` | Run tests in watch mode. |
| `npx tsc --noEmit` | Type-check the app. |
| `npm run lint` | Run ESLint. |
| `npm run format` | Rewrite supported files with Prettier. |
| `npm run build` | Generate the production site in `dist/`. |
| `npm run build:dev` | Generate a build using Vite's development mode. |
| `npm run preview` | Serve the generated build locally, normally at `http://localhost:4173`. |

## Site structure

| Route | Purpose |
| --- | --- |
| `/` | Homepage with collection previews and collector reviews. |
| `/shop` | Gallery with collection filters. `?collection=<slug>` opens a selected collection. |
| `/collections/<slug>` | Public artwork listing for a Wix collection. |
| `/artwork/<slug>` | Artwork gallery, product details, and acquisition options. |
| `/cart` | Shopping cart and handoff to Wix Hosted Checkout. |
| `/atelier-story` and `/about-the-artists` | The studio's process and artist profiles. |
| `/contact` | Bespoke commission and general enquiries. |

| Path | Contents |
| --- | --- |
| `src/routes/` | File-based routes and the root layout. |
| `src/components/` | Shared UI, header search, artwork galleries, and cart drawer. |
| `src/lib/wix/` | Wix client and integrations for catalog, checkout, reviews, and forms. |
| `src/styles.css` | Theme tokens and shared styles. |
| `src/test/` | Routing, catalog, cart, checkout, reviews, and form tests. |
| `public/` and `src/assets/` | Brand assets, images, and other site media. |
| `scripts/` | Build plugins for SEO and analytics plus maintenance scripts. |

Make route changes in `src/routes/` so TanStack Router can regenerate `src/routeTree.gen.ts`. The homepage and artwork pages share `CertificateStatement` for the acquisition certificate copy. Follow [AGENTS.md](AGENTS.md) when working on the connected Lovable project.

## Wix catalog, forms, and checkout

- **Catalog and search** — Manage artwork visibility, collection membership, images, pricing, and stock in Wix. The header search matches published artworks by title, item number, or medium. If a work appears in search but is missing from a collection, check its assignment in Wix.
- **Checkout** — Add a purchasable artwork to the cart and continue to Wix Hosted Checkout. The storefront displays the Wix catalog currency. Wix handles final pricing, payments, shipping, and the return to `/cart`.
- **Collector reviews** — The homepage reads public reviews from the Wix CMS collection `CollectorReviews` or `Reviews`.
- **Enquiries** — The default Wix Enquiry Form uses `name`, `email_1139`, `phone_b88d`, `inquiry_type`, and `tell_us_your_story`. Name and email are required. The phone field accepts a local number for the selected country and submits it with the country code. Artwork-originated enquiries include the artwork title.
- **Newsletter** — The footer uses the Wix Subscribe Form. Configure a consent checkbox target in Wix Forms if the signup should opt collectors into Wix Email Marketing.
- **Submission status** — An enquiry or signup shows a confirmation on `CONFIRMED` and acknowledges receipt on `PENDING`. Confirm pending records using an identity with Wix's **Manage form submissions** permission.

For a custom enquiry form, set both the form ID and the JSON mapping. Use the actual field targets from that form. Include `piece` when it has a dedicated artwork field.

```dotenv
VITE_WIX_ENQUIRY_FORM_ID=your_wix_form_id
VITE_WIX_ENQUIRY_FIELD_TARGETS='{"name":"name","email":"email","phone":"phone","enquiryType":"inquiry_type","vision":"story","piece":"artwork"}'
```

## Production deployment

1. Set the production Wix Client ID and `VITE_SITE_URL=https://thyhouseofart.com` in the build environment. Set any form and analytics overrides needed for production.
2. Run `npm ci`, `npm test`, and `npm run build`. Preview with `npm run preview`.
3. Publish the contents of `dist/` to the site's static host. Configure URL resolution in the order shown below.
4. After deployment, refresh a direct artwork URL, check a collection deep link, and verify search, cart, hosted checkout, and the Wix forms with test data.

| Request | Serve |
| --- | --- |
| `/` | `index.html` |
| `/shop`, `/atelier-story`, `/about-the-artists`, `/contact`, `/cart` | The matching generated `.html` file |
| Static files such as assets, `robots.txt`, and `sitemap.xml` | The requested file |
| Other app routes, including artwork and collection URLs | `spa.html` |

The build generates page-level metadata, `robots.txt`, and `sitemap.xml`. The sitemap includes Wix artwork and collection URLs when the catalog is reachable at build time. The Google Search Console and Bing Webmaster Tools verification tags are in `index.html`. After validating the release, submit the [production sitemap](https://thyhouseofart.com/sitemap.xml) in those accounts. Use a GTM History Change trigger if tracking client-side route changes through GTM.
