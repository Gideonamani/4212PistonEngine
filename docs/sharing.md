# Sharing links and link previews

How a link someone shares from the app looks in a chat app, and how it opens the same screen for the person who taps it (issues #152 and
#153).

## Why shared links go through share pages

The app is one `index.html`, and everything after the `#` (`#/explore`, `#/learn/<course>/<lesson>/step/3`) is the screen. Link-preview
crawlers (WhatsApp, Slack, iMessage, Facebook, X, LinkedIn) run no JavaScript and never send the part after `#`, so every address of the
app shows the same preview. A shared link therefore goes to a small page of its own under `s/`:

| Share page | Opens |
|---|---|
| `s/model/<model id>/?<shared view>` | `#/explore?model=<model id>&<shared view>` |
| `s/learn/<course>/` | `#/learn/<course>` |
| `s/learn/<course>/<lesson>/?step=<n>` | `#/learn/<course>/<lesson>/step/<n>`, or the lesson's start without a step |

Each page carries Open Graph and Twitter tags (title, description, a 1200 × 630 picture, absolute addresses) and a one-line script that
replaces itself with the app at that screen. `src/routes/share-links.mjs` holds the addresses, `scripts/share/share-pages.mjs` writes the
pages: `npm run build` puts them in `dist/s/` (`scripts/build_share_pages.mjs`, which also adds the site's own preview tags to
`dist/index.html`), and the dev server serves the same pages (`vite.config.ts`). The published address defaults to
`https://gideonamani.github.io/4212PistonEngine/`; set `SITE_URL` for a build that is published elsewhere. Share pages and cards are not
saved for offline use, and the service worker leaves navigations to `s/` alone, so a share page is never saved in place of the app.

## Share buttons

- **Explore**: the Share button in the controls panel header ("Share this view") makes a link from what is on screen when it is pressed.
- **Lesson step** header ("Share this lesson"): the lesson at the step on screen.
- **Course page** ("Share this course").

Each opens `src/components/ShareDialog.tsx`: the link (selectable), Copy link, and the device's own share sheet where there is one.

## The shared view

`src/viewer/core/shared-view.mjs` describes an Explore view in query parameters, version `v=1`:

| Parameter | What it holds |
|---|---|
| `part` | Selected part ids, comma-separated. `focus` is how they are drawn: `highlight`, `xray` or `isolate`. |
| `hide` | Hidden part ids. |
| `motion`, `at` | A saved motion other than the cylinder's own crank cycle, and where it is (0 to 100). |
| `angle` | The crank angle, for the crank cycle. `play=1` if it was playing. |
| `cut`, `pos`, `flip` | The section: axis `x`/`y`/`z`, position 0 to 100, and whether it is flipped. |
| `look` | The colours: `inspection`, `cad` or `toy`. |
| `cam` | Camera position and target, six numbers to five significant digits. |

When the app opens a link with a view, it hands the view to the viewer and keeps only `#/explore?model=<id>` in the address. Once the model
has loaded, the viewer puts the view back in order (colours, cut, motion, hidden and selected parts, camera last). A part, motion or colour
mode the model no longer has, because it was re-released after the link was made, is left out, and a notice over the model says what could
not be shown. Malformed values are dropped, never errors. The address otherwise follows the open model (`#/explore?model=<id>`), so a
reload or a copied address bar opens the same model, without the view.

## Preview cards

`web/share-cards/` holds a JPEG card for the site and for every model, course and lesson, made by `node scripts/build_share_cards.mjs` from
the picture each already has (the Explore gallery preview, the course banner, the lesson thumbnail) and its title. It needs the network for
the app's fonts. `web/share-cards/sources.json` records what each card was made from, and `scripts/test_share_pages.mjs` fails while a card
is missing, left over, or older than its picture or title. So after a model's preview is re-rendered, or a model, course or lesson is
added or renamed, run the script and look at the cards it changed. `--all` remakes every card, and raising `CARD_LAYOUT` in
`scripts/share/card-source.mjs` after a design change does the same.

## Checks

- `scripts/test_shared_view.mjs`: the view format, capture, and how a view is applied and what is skipped.
- `scripts/test_share_pages.mjs`: a page for everything a learner can open, current cards, absolute and escaped tags, each page's redirect
  run against `shareTarget`, and links that come back as the same screen.
- `scripts/test_routes.mjs`: Explore routes with a model and a view.
- `e2e/share.spec.ts`: a shared view link opens the same view and shares it again unchanged, a link with a missing part says so, the
  address follows the model, and lesson and course links reach their screens.

What these do not check: how each chat app actually draws the preview. After a deploy, paste a share link into a preview debugger
(Facebook's Sharing Debugger, opengraph.xyz) or a chat app to see it.
