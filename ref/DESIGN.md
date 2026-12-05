# TechNova E-commerce Website --- Design System & UI/UX Blueprint

> **Document purpose:** Primary visual and interaction specification for
> an original, premium consumer-electronics e-commerce website inspired
> by the supplied TechNova reference screenshot. This document describes
> design intent and implementation requirements; it is not website code.
>
> **Reference asset:**
> `TechNova E-commerce Website Design _ Smartwatches, Headphones & Earbuds UI.webp`\
> **Reference image dimensions:** 736 × 1307 px\
> **Product category represented:** Smartwatches, headphones, earbuds
> and charging accessories.\
> **Evidence labels:** **\[Visible\]** directly observable;
> **\[Estimated\]** approximate value inferred from the raster image;
> **\[Inferred\]** plausible behavior not verifiable from a static
> screenshot; **\[Recommendation\]** proposed improvement for the new
> implementation.

------------------------------------------------------------------------

## 1. Design philosophy and visual direction

### 1.1 Design concept

Build a **clean, confident, accessible electronics storefront** with a
fresh technology aesthetic. The visual language should communicate
product quality, convenience, trust and easy shopping.

The reference combines: - A predominantly white and pale mint canvas. -
Deep emerald green as the primary brand/action color. - Near-black
typography and footer surfaces. - Large, isolated product photography. -
Rounded cards and promotional panels. - A compact navigation system and
clearly separated shopping sections.

The result should feel modern and premium without becoming overly
futuristic, visually noisy or dependent on decorative effects.

### 1.2 Design principles

1.  **Product-first presentation:** Products and their photography
    should receive the strongest visual emphasis.
2.  **Clear shopping hierarchy:** Visitors should quickly understand the
    offer, product category, price and next action.
3.  **Consistent green action language:** Primary shopping actions,
    active states and selected indicators use the same green family.
4.  **Generous separation:** Use whitespace and subtle surfaces to
    distinguish content instead of heavy borders.
5.  **Trust at decision points:** Delivery, payment security, returns
    and support information should be visible where relevant.
6.  **Motion with purpose:** Animation should clarify state changes and
    add polish, never delay shopping.
7.  **Responsive by design:** Reflow content for small screens rather
    than shrinking the desktop composition.

### 1.3 Originality and adaptation

Use the reference as a direction, not a template to reproduce
pixel-for-pixel. Keep its green-and-white electronics identity,
product-led hero, category discovery, product grid, promotional banner
and trust messaging. Improve it through: - More consistent spacing and
typography. - Stronger keyboard and mobile usability. - Better product
information hierarchy. - Clear empty, loading, error and success
states. - Accessible contrast and touch targets. - Less visual crowding
in the header and footer. - A mobile layout designed specifically for
one-handed shopping.

------------------------------------------------------------------------

## 2. Screenshot analysis and confidence levels

### 2.1 Directly visible details

  -----------------------------------------------------------------------
  Area                    Screenshot observation  Evidence
  ----------------------- ----------------------- -----------------------
  Brand                   "TechNova" wordmark     Visible
                          with a green            
                          technology-themed mark  

  Announcement strip      Dark strip with         Visible
                          delivery, secure        
                          payment and support     
                          messages                

  Main header             Logo, Home, Shop,       Visible
                          Categories, About,      
                          Contact, search,        
                          account and cart        

  Hero                    Pale mint/white         Visible
                          promotional panel;      
                          "Smarter Life in Your   
                          Hands" headline; green  
                          emphasis; product       
                          cluster                 

  Hero actions            Green "Shop Now" and    Visible
                          outlined "Explore       
                          Collection" buttons     

  Hero benefits           Battery life, quality   Visible
                          and support icon labels 

  Category section        Four category tiles:    Visible
                          Smartwatches,           
                          Headphones, Earbuds,    
                          Accessories             

  Best sellers            Four product cards with Visible
                          discount labels,        
                          wishlist icons, product 
                          images, ratings, prices 
                          and Add to Cart actions 

  Promotion               Large "Up to 40% OFF"   Visible
                          banner with product     
                          imagery and dark action 
                          button                  

  Trust row               Free shipping, secure   Visible
                          checkout, easy returns  
                          and 24/7 support        

  Newsletter              Dark rounded panel,     Visible
                          email field and green   
                          Subscribe button        

  Footer                  Dark multi-column       Visible
                          footer with logo,       
                          links, categories,      
                          customer care and       
                          contact details         

  Bottom legal row        Copyright, privacy      Visible
                          policy and terms links  
  -----------------------------------------------------------------------

### 2.2 Estimated values

The screenshot is a flattened image and does not expose CSS, source
fonts, design tokens or original viewport metadata. The values below are
**design estimates for a new implementation**, not measurements of the
original source website.

-   Main content max-width: approximately 1200--1320 CSS px on wide
    desktop.
-   Desktop side gutters: approximately 24--40 px.
-   Main card radius: approximately 14--20 px.
-   Hero radius: approximately 18--24 px.
-   Primary green: approximately `#087A4B` to `#0B8050`.
-   Main text: approximately `#111817`.
-   Pale mint surface: approximately `#EAF4F0`.
-   Body text: approximately 14--16 px.
-   Main hero headline: approximately 42--52 px on desktop.
-   Product grid: four columns on wide desktop.
-   Section gaps: approximately 28--40 px.
-   Product image region: approximately square or slightly portrait.

### 2.3 Inferred, not confirmed

The screenshot does not prove that the following behaviors exist in the
original: - Sticky header or sticky announcement bar. - Working category
dropdown or mega menu. - Search autocomplete and live suggestions. -
Functional wishlist and cart state. - Product image hover swap or
zoom. - Hero carousel or timed slide transitions (small indicators are
visible). - Add-to-cart drawer or toast. - Product filtering, sorting or
pagination. - Mobile navigation drawer. - Actual responsive
breakpoints. - Animation library, easing curves or performance
characteristics.

Treat these as recommended product behaviors, not claims about the
reference implementation.

------------------------------------------------------------------------

## 3. Complete color system

### 3.1 Core palette

The HEX values below are **estimated/recommended design tokens**
selected to reproduce the screenshot's visual character. They are not
sampled source values.

  -----------------------------------------------------------------------
  Token                   HEX                     Intended use
  ----------------------- ----------------------- -----------------------
  Brand / Primary Green   `#087A4B`               Primary buttons, active
                                                  navigation, links and
                                                  selected states

  Brand Green Hover       `#06663F`               Hover and pressed state

  Brand Green Deep        `#064B35`               Deep accents and footer
                                                  details

  Mint Tint               `#EAF5F0`               Hero and promotional
                                                  backgrounds

  Mint Soft               `#F3F8F5`               Category and product
                                                  image surfaces

  Mint Mid                `#D7E9E0`               Subtle separators and
                                                  decorative shapes

  Text Primary            `#121817`               Headlines and main
                                                  content

  Text Secondary          `#59635F`               Descriptions and
                                                  metadata

  Text Muted              `#7B8580`               Secondary metadata and
                                                  placeholders

  Page Background         `#FFFFFF`               Main page background

  Surface                 `#FFFFFF`               Cards and navigation

  Surface Subtle          `#F7F9F8`               Secondary content
                                                  panels

  Border                  `#E5EBE7`               Card borders, dividers
                                                  and input outlines

  Dark Surface            `#101715`               Newsletter and footer
                                                  backgrounds

  Dark Surface Raised     `#18221E`               Footer columns and dark
                                                  panels

  On Dark                 `#F7FAF8`               Text and icons on dark
                                                  backgrounds

  Discount                `#087A4B`               Discount badges

  Success                 `#16794B`               Success messages

  Warning                 `#A96512`               Stock or delivery
                                                  warnings

  Error                   `#B42318`               Form and purchase
                                                  errors

  Focus                   `#176BCE`               Visible keyboard focus
                                                  ring
  -----------------------------------------------------------------------

### 3.2 Color usage rules

-   Use primary green for the most important action on a screen.
-   Keep large reading surfaces white or near-white.
-   Use mint as a supporting surface, not as a background for every
    section.
-   Reserve near-black for footer/newsletter and high-contrast text.
-   Do not use green text on a similar green background.
-   Discount badges must remain readable and must not be the only
    indication of a sale.
-   Maintain accessible text contrast; verify actual rendered
    combinations rather than assuming the palette passes.

### 3.3 Gradient direction

The reference hero and sale banner show soft mint tonal transitions and
abstract curved green shapes.

Recommended treatment: - Hero background: very light mint to white, with
a restrained green tint toward the image side. - Promotional banner:
pale mint base with darker green curved decorative forms behind the
product. - Avoid strong multi-color gradients, neon glows or excessive
glass effects; they conflict with the clean reference aesthetic.

Exact gradient stops are **recommended**, not visible source values.
Decorative shapes must not reduce text contrast.

------------------------------------------------------------------------

## 4. Typography system

### 4.1 Typeface direction

The screenshot uses a modern sans-serif appearance. The exact typeface
cannot be confirmed from the image.

Recommended type families: - **Primary:** Inter or Manrope for interface
text, navigation, product details and buttons. - **Optional display
accent:** Manrope bold/extra-bold or a similarly clean geometric
sans-serif for hero headlines.

Use one primary family wherever possible. A second family is optional
and should only be introduced if it adds a clear brand benefit.

### 4.2 Type scale (recommended desktop values)

  Role                      Size     Weight   Line height
  ------------------ ----------- ---------- -------------
  Hero headline        48--56 px   700--800    1.02--1.10
  Page title           32--38 px        700          1.12
  Section heading      24--28 px   650--750           1.2
  Product title        15--17 px   600--650          1.35
  Price                17--20 px        700           1.2
  Body                 15--16 px   400--500           1.5
  Navigation           13--15 px   500--600           1.3
  Button               14--15 px        600           1.2
  Caption/metadata     12--13 px   400--500          1.35
  Eyebrow/badge        11--12 px        600           1.2

All sizes are **recommendations**, not extracted measurements.

### 4.3 Hierarchy rules

-   Hero headline is the largest text element and should have a clear
    two-line maximum where possible.
-   Use green emphasis for a short phrase, not every word.
-   Section headings should be visually stronger than product titles.
-   Product name, rating and price should be scannable in that order.
-   Use muted text for secondary information, but do not make essential
    details too faint.
-   Avoid long all-caps paragraphs. Use uppercase only for compact
    labels if needed.

------------------------------------------------------------------------

## 5. Spacing, sizing and layout system

### 5.1 Spacing scale

Use a consistent 4 px base rhythm. The following are recommended tokens:

  Token     Value Typical use
  ------- ------- ---------------------------------
  1          4 px Icon/text micro-gap
  2          8 px Compact internal spacing
  3         12 px Badge and metadata spacing
  4         16 px Standard component gap
  5         20 px Card padding on compact layouts
  6         24 px Standard section inner spacing
  8         32 px Section spacing
  10        40 px Large section separation
  12        48 px Major desktop spacing
  16        64 px Hero/large section spacing
  20        80 px Large visual breathing room

### 5.2 Container and grid

Recommended layout: - Center the page content within a max-width
container of approximately 1280 px. - Use fluid side gutters: 20--24 px
on mobile, 28--40 px on tablet and 32--48 px on desktop. - Wide desktop
product grid: four columns. - Tablet: two or three columns depending on
available width. - Mobile: two columns for compact product browsing; use
one column only when product cards require larger imagery or content. -
Keep consistent gaps between cards; recommended 16--20 px desktop and
10--14 px mobile.

### 5.3 Alignment

-   Align section headings and their "View all" links on one horizontal
    baseline.
-   Align product card content consistently.
-   Keep hero text and CTA grouped on one side, product imagery on the
    other for desktop.
-   Use consistent image crop and visual scale within each product
    category.
-   Avoid arbitrary card heights; use consistent image and content
    regions.

------------------------------------------------------------------------

## 6. Page structure and section layout

The following is the recommended homepage information architecture,
based on the order visible in the reference.

### 6.1 Announcement bar

**Visible reference content:** Free delivery above \$50, secure payments
and 24/7 customer support.

Specification: - Compact dark horizontal strip. - Three evenly
distributed service messages on desktop, each with a simple line icon. -
Small high-contrast text. - On mobile, show one concise message at a
time or a horizontally compact message; do not squeeze three tiny labels
into an unreadable row. - Keep it static unless there is a clear
business need for rotation.

### 6.2 Main header

**Visible:** Logo, primary navigation, search, account and cart.

Specification: - White background. - Brand at left. - Main navigation
centered or adjacent to logo. - Search field and account/cart controls
on the right. - Active page indicated by green text and a subtle
underline or short indicator. - Cart icon includes a small item-count
badge. - Header height estimate: 64--80 px desktop. - Use a clear focus
state and accessible labels for icon-only actions.

### 6.3 Hero section

**Visible:** Rounded pale-mint panel, left-aligned text, product cluster
on the right, two CTAs and a row of benefits.

Specification: - Desktop two-column composition: copy approximately
44--50%; imagery approximately 50--56%. - Eyebrow pill above headline. -
Large two-tone headline. - Short supporting paragraph. - Primary filled
green CTA and secondary outlined CTA. - Benefit indicators below
actions. - Product cluster should be large, crisp and visually grounded
on a platform or clean surface. - Keep decorative background shapes
behind the product and avoid covering copy. - Recommended panel radius:
20--24 px. - Recommended desktop min-height: 360--440 px; adapt to
content and image ratio.

**Hero behavior:** The screenshot shows small slide indicators. A
carousel is therefore plausible but not confirmed. If implemented,
provide manual controls, pause/stop behavior for auto-rotation, and do
not rotate too quickly. A static hero is preferable if there is only one
strong campaign.

### 6.4 Shop by Category

**Visible:** Section heading, "View All Categories" link and four
category tiles.

Specification: - Heading and view-all link share a row. - Four image-led
category cards on desktop. - Pale neutral/mint background. -
Product/category image centered with generous whitespace. - Category
label near bottom. - Small circular arrow action at lower-right. - Whole
card should be clickable, not just the arrow. - Use consistent card
image proportions and avoid cropping important product silhouettes.

### 6.5 Best Sellers

**Visible:** Section heading, view-all link and four product cards.

Each product card includes: - Product image region. - Discount badge in
the top-left. - Wishlist control in the top-right. - Product title. -
Star rating and review count. - Current price and crossed-out previous
price. - Full-width green Add to Cart button.

Recommended: - Use equal card structure and align CTA buttons along the
bottom. - Use real review data; never fabricate ratings. - Show discount
percentage only when calculated from valid price data. - Product image
area should have a consistent ratio and a soft neutral surface. - Use a
subtle border and very light shadow rather than a heavy floating
effect. - Provide clear stock, variant and cart feedback where relevant.

### 6.6 Promotional banner

**Visible:** Wide mint/green banner with limited-time label, "Up to 40%
OFF" headline, supporting category text, dark CTA and product imagery.

Specification: - Full-width rounded promotional panel. - Text on left;
product visual on right for desktop. - Strong numerical offer
emphasis. - Dark CTA to contrast with the green palette. - Make campaign
terms and validity discoverable. - Do not use urgency claims unless the
offer is genuinely time-limited.

### 6.7 Trust/service strip

**Visible:** Four items: Free Shipping, Secure Checkout, Easy Returns
and 24/7 Support.

Specification: - Four equal columns on desktop. - Simple outline icon,
bold short title and smaller explanation. - Thin vertical dividers
between items. - On mobile, stack into a two-column grid or compact
list. - Link service claims to the relevant policy/help content.

### 6.8 Newsletter panel

**Visible:** Dark rounded horizontal panel, envelope icon, title and
supporting text, email field and green Subscribe button.

Specification: - Dark near-black/green surface. - High-contrast text. -
Email field with visible label or accessible name. - Green subscribe
action. - Clear validation, success and error feedback. - Explain what
the user will receive and provide privacy/consent information as legally
appropriate. - Mobile: stack text and form; input and button should
remain comfortably tappable.

### 6.9 Footer

**Visible:** Dark footer with brand and tagline, social icons, quick
links, categories, customer care and contact details; legal row at
bottom.

Specification: - Dark surface with light text. - Four or five columns on
desktop. - Brand column includes logo, concise tagline and social
links. - Link columns have clear headings and adequate line spacing. -
Contact methods should be real and clickable (email, phone, address/map
where appropriate). - Bottom legal row separated by a subtle border. -
Mobile: collapse into stacked sections or accessible accordions; do not
use tiny multi-column text.

------------------------------------------------------------------------

## 7. Navigation and header system

### 7.1 Desktop navigation

Primary links represented in the reference: - Home - Shop - Categories -
About - Contact

Recommended additions only if needed: - Deals - New Arrivals - Track
Order

Rules: - Keep primary navigation concise. - Categories may open a
dropdown or mega menu. - Dropdown opens on click and supports keyboard
navigation; hover may be an enhancement, not the only trigger. - Current
page has a persistent active state. - Search, account and cart remain
visually distinct from text navigation.

### 7.2 Search

Recommended behavior: - Search field has a descriptive accessible
label. - Search icon and placeholder are visible. - Suggestions can show
product name, thumbnail and price. - Empty results state provides a
useful recovery path. - Escape closes suggestions; arrow keys move
through suggestions; Enter opens the selected result. - Mobile search
should be easy to access without crowding the header.

### 7.3 Account and cart

-   Account icon opens sign-in/account destination.
-   Cart icon shows a count badge and opens cart page or side drawer.
-   Count badge must remain legible at small sizes.
-   Cart updates should provide feedback.
-   Do not rely on icon shape alone; provide accessible names.

------------------------------------------------------------------------

## 8. Product cards and product display system

### 8.1 Card anatomy

1.  Image container.
2.  Discount/sale badge when applicable.
3.  Wishlist action.
4.  Product title.
5.  Rating and review count.
6.  Current price.
7.  Optional previous price.
8.  Add to Cart action.

### 8.2 Visual specifications

-   Card background: white.
-   Border: subtle neutral border.
-   Radius estimate: 14--18 px.
-   Shadow: very light, used mainly to separate the card from the page.
-   Image surface: white or soft neutral/mint.
-   Product image: centered, contained rather than aggressively cropped.
-   Internal padding: approximately 10--16 px.
-   Consistent vertical rhythm across all cards.

### 8.3 Product image rules

-   Use consistent aspect ratios within a collection.
-   Use high-resolution product cutouts on clean backgrounds for
    electronics.
-   Keep object scale consistent across similar products.
-   Avoid mixing lifestyle photos and isolated cutouts in the same grid
    unless the art direction is intentional.
-   Provide alternate image views on product detail pages.
-   Never stretch product images.

### 8.4 Product card interactions

**Inferred/recommended, not verified in screenshot:** - Hover: slight
elevation or image scale of approximately 1.02--1.04. - Wishlist:
toggles selected state and announces the result. - Add to Cart: button
changes to a loading/added state, updates cart count and confirms the
action. - Card click opens product detail; inner controls must not
accidentally trigger card navigation. - Touch devices receive equivalent
tap interactions without hover dependence.

### 8.5 Product detail page

The screenshot does not show a product detail page. Recommended design
continuation: - Breadcrumbs. - Large image gallery and thumbnails. -
Product name, rating, price and availability. - Variant selectors where
relevant. - Quantity control. - Primary Add to Cart action. -
Delivery/returns summary. - Product description and specifications. -
Reviews and related products. - Sticky purchase summary on wide desktop
only if it does not obstruct content.

------------------------------------------------------------------------

## 9. Buttons, badges, icons and UI components

### 9.1 Button hierarchy

**Primary button** - Green fill. - White label and clear action. -
Rounded corners, approximately 10--14 px. - Medium/semibold text. - Used
for Shop Now, Add to Cart and Subscribe.

**Secondary button** - White or transparent fill. - Dark text. - Thin
neutral/dark border. - Used for Explore Collection and less prominent
actions.

**Dark promotional button** - Near-black fill with white label. -
Reserved for high-contrast campaign panels.

**Icon button** - Transparent or subtle surface. - Clear
hover/focus/pressed states. - Minimum recommended interactive target: 44
× 44 CSS px.

### 9.2 Button states

Define and design: - Default. - Hover. - Focus-visible. - Pressed. -
Disabled. - Loading. - Success/added.

Disabled buttons must remain legible. Loading states must prevent
accidental duplicate submissions where appropriate.

### 9.3 Badges

-   Discount badge: compact green pill with white text.
-   Eyebrow label: pale mint/neutral pill with dark text.
-   Stock badges: use distinct semantic colors and text labels.
-   Do not communicate sale or stock status through color alone.

### 9.4 Icons

Use one consistent line-icon family, such as Lucide or an equivalent.
Recommended visual properties: - Consistent stroke width. - Rounded or
clean line endings. - 18--22 px for common header/service icons. -
14--18 px for compact card actions. - Use recognizable symbols and pair
unfamiliar icons with text.

Do not mix filled, outlined and hand-drawn icon styles without a
deliberate system.

------------------------------------------------------------------------

## 10. Backgrounds, gradients, shadows, glass and depth

### 10.1 Surface hierarchy

1.  Main page: white.
2.  Secondary panels: very light grey/green.
3.  Product image regions: white or pale mint.
4.  Hero and campaign: soft mint gradient and restrained abstract
    shapes.
5.  Newsletter/footer: deep near-black green.

### 10.2 Shadows

Recommended subtle elevation: - Product card: very soft shadow, low
opacity and small blur. - Dropdown/cart drawer: more visible shadow to
indicate overlay depth. - Hero: generally no heavy shadow; rely on
contrast and rounded surface. - Avoid dark, large, blurry shadows under
every section.

Shadow values should be tuned in browser against actual surfaces;
screenshot pixels do not reveal the original shadow parameters.

### 10.3 Glassmorphism and glow

The reference does **not** visibly rely on glassmorphism or neon glow.
Do not introduce these as dominant effects. If a translucent overlay is
needed for a menu or modal, use restrained blur with an opaque fallback
and maintain contrast.

### 10.4 Decorative shapes

-   Use soft curved green forms behind hero/promotional product images.
-   Keep shapes low contrast.
-   Treat decoration as background, never as an interactive control.
-   Ensure decoration does not obscure text or product edges.

------------------------------------------------------------------------

## 11. Animation and interaction specifications

The static screenshot cannot establish the source motion system. The
following are **recommended interaction specifications** for a polished
implementation.

  Interaction          Recommended behavior                      Suggested timing
  -------------------- --------------------------------------- ------------------
  Button hover         Slight darkening and subtle elevation          140--180 ms
  Product card hover   Small lift and image scale                     180--240 ms
  Wishlist toggle      Clear filled/selected state                    150--200 ms
  Cart confirmation    Toast or cart drawer feedback                  180--260 ms
  Dropdown             Fade/translate into place                      140--200 ms
  Section reveal       Subtle opacity/vertical reveal                 300--450 ms
  Carousel movement    Smooth horizontal slide                        300--450 ms
  Accordion            Height/opacity transition                      180--240 ms

### 11.1 Motion principles

-   Prefer opacity and transform animations.
-   Avoid animating large layout dimensions where possible.
-   Do not animate every element as the page loads.
-   Keep motion short and purposeful.
-   Avoid scroll hijacking and excessive parallax.
-   Respect `prefers-reduced-motion`.
-   Ensure important content remains available if animation is disabled.
-   Avoid autoplaying promotional motion that distracts from shopping.

### 11.2 Required interaction states

Design and document: - Navigation open/closed. - Search focused,
suggestions open, no results and error. - Wishlist inactive/active. -
Add-to-cart idle/loading/success/error. - Cart empty/populated. -
Newsletter idle/invalid/submitting/success/error. - Mobile menu
open/closed. - Product filter expanded/selected/cleared. - Form
validation and disabled states.

------------------------------------------------------------------------

## 12. Responsive design rules and breakpoints

The screenshot does not provide actual responsive variants. The
following breakpoints are **recommended starting points**, to be
adjusted after testing content and layouts.

  ------------------------------------------------------------------------
  Name                                Viewport width Layout guidance
  --------------------- ---------------------------- ---------------------
  Small mobile                              ≤ 480 px Single-column hero;
                                                     two-column compact
                                                     product grid; mobile
                                                     navigation

  Large mobile                           481--767 px Compact header;
                                                     two-column products;
                                                     stacked promotional
                                                     content

  Tablet                                768--1023 px Two/three product
                                                     columns; condensed
                                                     navigation; reduced
                                                     hero scale

  Desktop                              1024--1279 px Three/four product
                                                     columns; full
                                                     navigation

  Wide desktop                             ≥ 1280 px Four-column products;
                                                     centered max-width
                                                     container
  ------------------------------------------------------------------------

### 12.1 Responsive behavior by section

-   Announcement bar: reduce message count or rotate one message on
    narrow screens.
-   Header: replace full navigation with menu button on mobile; retain
    search and cart access.
-   Hero: stack text and product imagery; CTA buttons can become
    full-width or wrap.
-   Category grid: two columns on mobile; four on wide desktop.
-   Product grid: two columns on mobile where product details remain
    readable; three/four on larger screens.
-   Promotional banner: stack text and imagery on mobile.
-   Trust strip: two columns or stacked list on mobile.
-   Newsletter: vertical form layout on mobile.
-   Footer: stacked columns or accessible accordions.

### 12.2 Responsive quality rules

-   No horizontal page overflow.
-   No clipped product titles or prices.
-   Touch targets are comfortable.
-   Search, account and cart remain discoverable.
-   Images retain sensible proportions.
-   Text does not overlap decorative imagery.
-   Use fluid sizing and content-aware wrapping rather than fixed
    desktop widths.

------------------------------------------------------------------------

## 13. Mobile-specific UI/UX behavior

Mobile is not a reduced desktop screenshot; it is a first-class shopping
experience.

Recommended mobile header: - Brand mark/logo. - Menu control. - Search
access. - Cart access. - Keep account access available in menu or
header.

Recommended mobile shopping: - Two-column product grid with sufficient
card width. - Compact but readable product titles and prices. - Product
image area large enough to recognize the item. - Add-to-cart control
must remain easy to tap. - Filter and sort controls should open a bottom
sheet or clear panel. - Cart drawer may become a full-height or
near-full-height sheet. - Product detail purchase action may use a
sticky bottom action area, ensuring it does not cover important
content. - Avoid hover-only functionality. - Ensure keyboard does not
hide form submission controls on mobile.

------------------------------------------------------------------------

## 14. Image and asset guidelines

### 14.1 Product photography

The reference relies heavily on isolated product photography. Continue
this style: - Use high-resolution, sharp images. - Prefer clean
backgrounds and consistent lighting. - Keep similar product categories
visually consistent. - Use realistic shadows/contact surfaces rather
than artificial heavy glow. - Show product details accurately; do not
distort screens, logos, ports or accessories. - Provide alternate angles
and in-use imagery on product detail pages.

### 14.2 Hero and campaign imagery

-   Use a deliberate product cluster with clear hierarchy.
-   Avoid overcrowding the hero with too many items.
-   Use a transparent PNG/WebP cutout or a carefully art-directed
    composite where appropriate.
-   Preserve enough negative space for copy.
-   Keep background shapes subtle.
-   Optimize image sizes and serve modern formats where supported.

### 14.3 Asset consistency

Create a consistent asset specification: - Category tiles: same aspect
ratio and image treatment. - Product cards: same crop and object
scale. - Hero: high-resolution wide composition. - Promotional banner:
wide landscape image with copy-safe space. - Icons: one consistent
set. - Logos: vector preferred; provide light and dark variants if
needed.

### 14.4 Accessibility for images

-   Meaningful product images require useful alt text, e.g. product name
    and view.
-   Decorative background shapes should have empty alt text or be CSS
    decoration.
-   Do not place essential offer text only inside an image.
-   Ensure text overlays remain readable at all crop sizes.

------------------------------------------------------------------------

## 15. Component design specifications

The interface should be organized as reusable design components. Names
below describe design responsibilities, not code.

  Component            Design responsibility              Important states
  -------------------- ---------------------------------- -----------------------------------
  Announcement Bar     Service/offer messages             Default, compact
  Site Header          Logo, navigation, actions          Default, scrolled, mobile
  Navigation Menu      Category links                     Closed, open, focused
  Search Field         Product discovery                  Idle, focused, suggestions, empty
  Cart Indicator       Cart count/access                  Empty, populated
  Hero Panel           Main campaign story                Static or carousel
  Benefit Item         Short trust/value message          Default
  Section Heading      Title and optional view-all link   Default
  Category Card        Category image and label           Default, hover, focus
  Product Card         Product summary and action         Default, hover, wishlist
  Discount Badge       Valid promotional percentage       Visible/hidden
  Rating Display       Rating and review count            Rated/unrated
  Price Display        Current and previous price         Regular/sale
  Add-to-Cart Button   Purchase action                    Idle/loading/success/error
  Promo Banner         Campaign offer                     Default
  Trust Item           Service assurance                  Default
  Newsletter Form      Email subscription                 Idle/invalid/loading/success
  Footer Column        Navigation/help/contact            Expanded/collapsed
  Toast/Notice         Action feedback                    Success/error/info
  Cart Drawer          Cart summary                       Empty/populated/loading

### 15.1 Component consistency

-   Reuse the same radius, spacing and button hierarchy.
-   Keep card image regions consistent.
-   Use the same active green for links and selected states.
-   Keep component states visually distinct.
-   Avoid creating near-duplicate button styles for every section.
-   Define empty and error states as part of the design, not as
    afterthoughts.

------------------------------------------------------------------------

## 16. Accessibility and usability guidelines

Accessibility is a required part of the design system.

### 16.1 Contrast and readability

-   Target WCAG 2.2 AA contrast: 4.5:1 for normal text and 3:1 for large
    text, with applicable non-text contrast requirements.
-   Test green buttons, muted text, badges and footer links against
    their actual backgrounds.
-   Do not use pale grey for essential product information.
-   Support browser zoom and text enlargement without loss of content.

### 16.2 Keyboard and focus

-   All controls must be keyboard accessible.
-   Provide visible focus indicators.
-   Menus and dialogs must support expected keyboard behavior.
-   Focus must move logically when a drawer/dialog opens and return
    appropriately when it closes.
-   Do not use hover as the only way to reveal content.

### 16.3 Semantics and assistive technology

-   Use meaningful page headings in logical order.
-   Use buttons for actions and links for navigation.
-   Provide accessible names for icon-only controls.
-   Announce cart updates and form results to assistive technology.
-   Associate form labels and validation messages with their fields.
-   Make carousel controls understandable and keyboard-operable.

### 16.4 E-commerce usability

-   Show price, availability, delivery and return information clearly.
-   Do not hide important costs until the final checkout step.
-   Make sale prices and previous prices unambiguous.
-   Keep checkout forms short and understandable.
-   Provide clear error recovery.
-   Avoid deceptive urgency, preselected paid add-ons or misleading
    discount claims.

------------------------------------------------------------------------

## 17. Frontend implementation recommendations

This section describes design implementation considerations, not source
code.

### 17.1 Design tokens

Maintain a single source of truth for: - Brand and semantic colors. -
Typography families, sizes and weights. - Spacing scale. - Container
widths and breakpoints. - Radius values. - Border styles. - Shadows. -
Motion durations and easing. - Layering/z-index conventions.

Avoid scattered one-off values that cause visual drift.

### 17.2 Component architecture

Organize the visual system around reusable components and page sections.
Shared components should have documented variants and states. Product
card styling should remain consistent across homepage, category listing,
search results and recommendations.

### 17.3 Responsive implementation

-   Use fluid containers and responsive grids.
-   Prefer content-driven sizing over fixed heights.
-   Keep image aspect ratios stable.
-   Test long product names, large prices and missing ratings.
-   Verify the header and product grid at intermediate widths, not only
    the named breakpoints.

### 17.4 Performance and motion

-   Optimize and appropriately size images.
-   Lazy-load below-the-fold imagery.
-   Prioritize the hero image when it is the main visual content.
-   Avoid large animation bundles for simple transitions.
-   Prefer transform/opacity motion.
-   Prevent layout shifts by reserving image dimensions.
-   Respect reduced-motion preferences.

### 17.5 Data integrity in UI

-   Display only real product prices, review counts, availability and
    discounts.
-   Provide sensible UI for missing product images or ratings.
-   Cart quantity and price summaries must remain consistent.
-   Avoid showing false stock scarcity or unsupported delivery
    guarantees.

------------------------------------------------------------------------

## 18. Design quality checklist

Use this checklist during design review and before implementation is
considered complete.

### Brand and visual identity

-   [ ] Green-and-white electronics identity is consistent.
-   [ ] Typography hierarchy is clear.
-   [ ] Product photography is cohesive.
-   [ ] Decorative shapes do not overpower content.
-   [ ] Dark sections are used intentionally.

### Layout and content

-   [ ] Hero communicates the store's value quickly.
-   [ ] Category discovery is easy.
-   [ ] Product cards align consistently.
-   [ ] Section spacing follows a coherent rhythm.
-   [ ] Promotional claims are clear and accurate.
-   [ ] Footer links and contact details are usable.

### Shopping experience

-   [ ] Search is discoverable and usable.
-   [ ] Product details and pricing are easy to scan.
-   [ ] Wishlist state is clear.
-   [ ] Add-to-cart feedback is immediate.
-   [ ] Cart empty and populated states are designed.
-   [ ] Checkout is understandable and trustworthy.

### Responsive behavior

-   [ ] Mobile header is uncluttered.
-   [ ] Product grid works at small widths.
-   [ ] Hero stacks without losing its hierarchy.
-   [ ] No horizontal overflow.
-   [ ] Buttons and form controls are touch-friendly.
-   [ ] Footer is readable on mobile.

### Accessibility

-   [ ] Text contrast is verified.
-   [ ] Keyboard focus is visible.
-   [ ] Icon-only controls have accessible names.
-   [ ] Forms have labels and useful errors.
-   [ ] Reduced motion is supported.
-   [ ] Product images have appropriate alt text.

### Quality and performance

-   [ ] Images are optimized.
-   [ ] Image dimensions prevent layout shift.
-   [ ] Animations are restrained and purposeful.
-   [ ] Loading, empty, error and success states are documented.
-   [ ] No essential information depends on hover or color alone.

------------------------------------------------------------------------

## 19. Implementation priorities

Prioritize the design work in the following order.

### Priority 1 --- Foundation

-   Confirm brand identity and final green/neutral palette.
-   Establish typography and spacing tokens.
-   Define content container, responsive grid and breakpoints.
-   Establish image treatment and component radius/shadow rules.

### Priority 2 --- Core shopping structure

-   Header, navigation and search.
-   Hero section.
-   Category cards.
-   Product cards and product listing.
-   Product detail page.
-   Cart and checkout visual flow.

### Priority 3 --- Trust and conversion content

-   Announcement bar.
-   Delivery/payment/support messages.
-   Promotional banner.
-   Newsletter.
-   Footer and policy links.

### Priority 4 --- Interaction polish

-   Menu and search states.
-   Wishlist and cart feedback.
-   Product hover/touch states.
-   Form validation and confirmation.
-   Optional carousel and restrained reveal animations.

### Priority 5 --- Responsive and accessibility validation

-   Mobile-first review.
-   Tablet and wide-screen review.
-   Keyboard and screen-reader review.
-   Contrast and reduced-motion checks.
-   Image and performance review.

------------------------------------------------------------------------

## 20. Final design direction summary

**Design direction:** Premium Minimal Tech Commerce.

**Brand character:** Modern, trustworthy, fresh, product-focused and
approachable.

**Primary visual identity:** White and soft mint surfaces, deep emerald
green actions, near-black typography and restrained dark
footer/newsletter panels.

**Layout language:** Centered content container, clean horizontal
navigation, split hero, image-led category tiles, structured product
grid, wide campaign banner, trust strip and multi-column footer.

**Product presentation:** Clean isolated electronics photography,
consistent image scale, compact discount badges, clear rating/price
hierarchy and prominent green Add to Cart action.

**Motion direction:** Subtle, quick and functional. Prioritize feedback,
state clarity and smooth transitions over decorative animation.

**Mobile direction:** Compact navigation, stacked hero, two-column
product browsing where practical, simplified trust content and a
vertically organized footer.

**Do not copy blindly:** Preserve the visual character, but improve
spacing consistency, accessibility, mobile behavior, shopping feedback,
truthful product data and the completeness of page states.

------------------------------------------------------------------------

## 21. Reference limitations and design assumptions

This blueprint is based on one static full-page screenshot only. The
following cannot be determined with certainty: - Exact original HEX
values, font files, font weights or CSS measurements. - Original desktop
viewport and responsive breakpoints. - Whether the hero indicators
represent a working carousel. - Menu, search, cart, wishlist and
checkout functionality. - Actual hover, focus, pressed and loading
states. - Original animation timing, easing, shadow values or image
source dimensions. - Whether the shown prices, discounts, contact
details and shipping thresholds are real.

All numeric design tokens and behavior recommendations in this document
should therefore be treated as a proposed design system for the new
TechNova-inspired storefront, not as recovered source implementation
data.

**End of design specification.**
