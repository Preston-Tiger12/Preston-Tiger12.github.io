# Changelog

All notable changes to the portfolio site.

## 1.2.4 · 22 December 2026

### Added
- **A new F1 car.** The original body is fused with the detailed parts from the Anatomy model: halo, power unit, gearbox, suspension, floor and the stretched engine cover. It has gold mirrors, a polished chrome finish, and livery from the Tiger cards: the Tiger orbit on the sidepods and rear wing, "Be Brave" on the engine cover and a star on the nose and front wing.
- **The car looks like it is moving.** The five-spoke gold wheels roll all the time and spin up when you scroll. Light trails come off the wing tips, speed streaks run along the ground under the tyres, and exhaust smoke stretches out the faster you scroll.
- **A magic circle under the car.** Once the page has loaded it draws itself in about 7 seconds: two rings, a band of rune ticks, a chain of stars and a cyan six-pointed star traced by two pens, with white stars floating up from it. It fades when the car is taken apart and draws itself again when the car comes back.
- **A night sky in dark mode** on Home and About: layered stars, orbit arcs, a ringed planet and the odd shooting star, sometimes two or three at once. The footer is lightly blurred so the sky runs behind it.
- **Constellation tabs.** The navigation draws each page as a small constellation: a house for Home, a figure for About, a sun for the solar project and a lightning bolt for the piezo harvester.
- **A glassy floor** under the car and the skateboard that reflects the sky, and fades away when they take off.
- **Inspector upgrades.** It now opens with the car assembled and has an "Explode view" button. Airflow lines flow around the body and under the rear wing and never pass through it, with an on/off switch and a slider for how many lines. It has the night sky, the floor, a blueprint grid and the magic circle.

### Changed
- **Faster pages.** The car draws with about a third fewer draw calls, shaders are prepared in stages so the loading screen clears sooner, the next pages load quietly in the background while you are on Home, and the previous page's 3D scene is freed when you leave it.
- **Contact on phones.** The rocket keeps to its own lane beside the contact cards, so it no longer covers them, and the email address wraps before the @.
- **Updates load together.** Every script now carries the build number, so a returning visitor never gets a mix of new and cached code.
- **Scrollbars** are hidden across the site.

### Fixed
- **White flash when closing the inspector.** The overlay now fades out before its 3D canvas is released.
- **Reduced motion.** With "reduce motion" turned on, the magic circle is simply there, the wheels only turn when you scroll and the shooting stars and sparks are off.

## 1.2.3 · 21 December 2026

### Added
- **Email and LinkedIn on the contact cards and in the menu.** Both were empty before, so the contact section only showed status and socials.
- **Link previews.** Open Graph tags so a shared link shows a title and description in Teams, LinkedIn and messaging apps.
- **A plain page without JavaScript.** A short `<noscript>` version with name, intro, projects and contact. With JavaScript on, the site looks exactly as before.

### Changed
- **Intro line** tightened to "I design dreams, and make them real." with *dreams* still in gold script.
- **Numbers:** "1,150 units" now reads as Cielo Luxe's first supplier order.
- **Racing:** uses HERT's new name, Hull Engineering Racing Team, and mentions the new combustion car for Formula Student UK.

## 1.2.2 · 15 October 2026

### Fixed
- **"a.k.a. Tiger" overlapping PRESTON on phones.** On narrow screens the PRESTON line spans the full width, so the gold Tiger was drawn on top of it. On phones (760px and below) Tiger now sits just under PRESTON, clear of both the name and the tagline. Desktop is unchanged.

## 1.2.1 · 10 October 2026

### Fixed
- **Old page showing after an update.** Browsers could keep showing the previous version of the page for up to 10 minutes after a deploy. The page now checks `version.json` (always fetched fresh) when it loads and reloads itself once if a newer build is out. Each release bumps the build number in `version.json`, in the page, and on the CSS and script links.

## 1.2.0 · 10 October 2026

### Added
- **Brand mark in the header.** A chrome four-point north star, drawn as inline SVG so it stays sharp at any size. The chrome is silver in dark mode and black in light mode.
- **One-time reveal.** When the loader lifts, three gold claw marks slash across the header and the tears widen until the star shows through. The claws then fade and only the star stays. On pages with no loader it plays after a short delay. Visitors with reduced motion turned on just see the star.
- **Theme switch.** The star spins a quarter turn while the chrome fades to the new colour, with a brief gold glint.
- **Cursor orbit.** Over the star, the custom cursor no longer covers it: the ring locks into an orbit around the star with a soft gold halo, and the dot rides the ring on the side the mouse is on. The star swells slightly and a sheen sweeps across it.
- **Favicon** (favicon.svg): the star on a midnight tile.

### Fixed
- **Star missing after an update.** Browsers could keep the old script for up to 10 minutes alongside the new page, which left the star in its hidden pre-intro state. The stylesheet, script and favicon links now carry a version number (`?v=1.2.0`) so an update always loads together, and the star fades in on its own after 5 seconds if the intro never starts.

## 1.1.0 · 10 October 2026

### Changed
- **About page title** is now "Engineer. Be Brave." (it was "Engineer. Serial starter."). It uses the same cinematic style as the home statement: uppercase words blur in from depth one after another, with "Brave" set large in the Pinyon Script hand-lettered font, in gold (blue in light mode). The title is already on screen when the page opens, so it plays on load instead of being tied to scrolling.

## 1.0.1 · 10 October 2026

### Fixed
- **Hero name losing its first letter.** On some loads the first letter of each row of the hero name ("N" in NTWALI, "P" in PRESTON) stayed hidden below its clip, so the page read "TWALI / RESTON". The intro rise and the scroll-scrubbed split-apart effect both animated `yPercent` on the same letters. When ScrollTrigger refreshed mid-intro (on a resize, for example), the scrubbed timeline recorded the half-risen value as its start and held it there. The intro rise now animates `y` in pixels, so the two effects no longer share a property.

## 1.0.0 · 9 October 2026

- First public release on GitHub Pages: home (F1 car, jet formation, rocket), about, and the Solar TEG satellite and piezo harvester project pages.
- Midnight-blue dark theme (#070B19) in place of pure black.
