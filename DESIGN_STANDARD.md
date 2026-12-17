# Mohamed Ali Computer Store — Visual & UX Design Standard

This file is the permanent visual quality contract for the storefront and interactive screens, extending [docs/ui/design-system.md](docs/ui/design-system.md). Every UI change and visual review must satisfy all 5 pillars below.

## 1. Soft & Smooth UI (Typography, Icons, Controls)
- **Font smoothing:** Global `antialiased` (`-webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale`) on `body`.
- **Typography:** `Plus Jakarta Sans` (English, headings, tabular numbers) paired with `IBM Plex Sans Arabic` (Arabic) in balanced weights (`400`, `500`, `600`, `700`).
- **Icons:** Unified thin stroke (`ICON_STROKE = 1.6`) across all Lucide icons with crisp baseline alignment beside labels.
- **Motion & Controls:** Silky exponential ease-out (`cubic-bezier(0.16, 1, 0.3, 1)`), calm transitions (`duration-200` / `duration-300`), tactile press feedback (`active:scale-[0.98]`), mobile-comfortable touch targets (`min-h-[44px]`), and soft borderless surfaces (`border-0 shadow-xs hover:shadow-md`).

## 2. Hybrid Layout Width & Hero Banner Modes
- **Hybrid Width:**
  - **Hero Banners:** Full-width cinema container (`max-w-[1920px] w-full`) so promotional artwork commands attention immediately.
  - **Content & Cards:** Centered spacious container (`max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8`) so product cards, categories, and brands stay balanced and never stretch excessively on ultra-wide screens.
- **Banner Modes (`fullSlider` | `static` | `split` | `collage`):**
  - **Auto-Slider (`fullSlider`):** Smoothly rotates through uploaded banners every **5000ms**, pauses on hover/focus (`Pause on Hover`), with soft glass `<` / `>` arrows and pill progress dots.
  - **Clean Full-Image Display:** Owner-designed uploaded banner images render cleanly (`21:9` desktop / `16:9` mobile) without forcing dark gradients or heavy text overlays over custom artwork.
  - **Static (`static`):** Displays a single fixed hero banner with no arrows or motion.

## 3. Balanced, Informative Product Cards (Zero Dead Space)
- **Original Mohamed Ali Identity:** Borderless soft card, `aspect-[4/3]` contained photo stage, borderless soft squircle floating actions (Wishlist + Quick View), and Mohamed Ali's signature soft-tinted pill Add button (`bg-primary-soft text-link hover:bg-primary hover:text-on-primary`).
- **Information Density:** Every card shows brand overline, 2-line aligned title (`line-clamp-2 min-h-11`), short spec pills (`AM5`, `65 W`, `DDR5`), live stock indicator, and aligned bottom price + CTA bar (`flex-col justify-between`).
- **Real Assets Only:** Official manufacturer transparent PNGs for categories and crisp official SVG logos for brands (prioritized first, uniform baseline alignment, zero colored demo placeholders).

## 4. Product Details, Quick View & PC Builder
- **Product Page (`/p/[slug]`):** Balanced `6 / 6` desktop grid (`max-h-[460px]` contained gallery, zero cropping, zero RTL overflow), key spec cards, silky radio tier selector (`ChoiceTile`) with animated rolling total (`AnimatedPrice`), and structured tabbed specs below.
- **Quick View Modal:** Localized Arabic & English spec labels (never raw snake_case keys), interactive thumbnails, quantity stepper, Add to Cart, and Full Details link.
- **PC Builder (`/builder`):** Compact horizontal part rows with non-cropped `object-contain` thumbnails, localized spec pills with units, clickable live spec quick-filter chips (`AM4`, `AM5`, `LGA1700`, `DDR4`, `DDR5`), animated rolling total price, and smooth `500ms` progress bar.

## 5. All-Screen Responsiveness & Visual Verification
- Verify every storefront update across **Mobile (`360px`)**, **Tablet (`768px`)**, and **Desktop (`1440px`)** in both **Arabic (RTL)** and **English (LTR)**, and both **Light** and **Dark** themes.
- Run a focused visual review (up to 2 rounds) inspecting live screenshots before sign-off.
