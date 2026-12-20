# Daniel Danek Portfolio

DANIELOZA opens with an interactive Blender portrait, a personal profile and collaboration options. Three featured projects lead into seven more projects and contact links. Both [Polish](https://danieloza.vercel.app/) and [English](https://danieloza.vercel.app/en.html) versions are available. The separate English technical profile, including the project archive and theme controls, lives in `engineering.html`.

The website has no work-history section. Employment is described only in tailored CVs, which are shared separately. Independent portfolio and R&D projects have their own section. No confidential client names, internal code, or private infrastructure identifiers are published.

There is no public CV download. Recruitment CVs are tailored and shared separately, not bundled with this website.

## Run locally

Serve over HTTP so that the local SVG icon sprite and clipboard behavior work consistently:

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:8766`. The development server binds only to the local computer.

## Validate and build

```sh
npm run assets
npx playwright install chromium
npm run check
```

`npm run assets` bundles the Three.js viewer and assembles the icons and self-hosted fonts with their licenses. The committed public assets allow `npm run build` to stage the website without installing packages. `npm test` checks desktop/mobile layouts, local image loading, the absence of a work-history section, keyboard disclosure controls, theme persistence, absence of a public CV, anchors, clipboard feedback, reduced-motion behavior, and content without JavaScript.

`dist/` contains only the public site and asset credits. Development dependencies, test output, and repository metadata are not deployed.

With the local server running, `npm run audit` writes Lighthouse HTML/JSON reports to `artifacts/`. The validation workflow runs the build and browser tests for pushes and pull requests.

## Content editing

- Edit the shared layout and Polish copy in `index.html`. Keep the corresponding English phrases in `scripts/english.mjs` up to date. The development server and build generate `en.html` from these files. The page works without JavaScript. With JavaScript enabled, the language links follow the current section.
- Edit the English technical archive in `engineering.html`. The language tests check all external project links in the archive against both 3D pages.
- Layout in `assets/css/studio.css` and `assets/css/sections.css`. Scroll and input in `assets/js/studio.js`.
- Edit the 3D viewer in `src/` and run `npm run assets` to refresh its browser bundle.
- The F1 helmet (shell, visor, intakes and the pulsing wireframe) is modelled by `art/blender/helmet.py` and exported with the portrait. Its livery is painted in the browser by `src/helmet.js`, with sponsor decals from `assets/portrait/sponsors/`.
- The site loads the exported GLB model and WebP poster directly. Blender 5.3 is only needed to regenerate the portrait. The script uses landmarks from the original illustration. Pass the original JPEG on the first run, or use `--use-packed` if you have the local scene in `art/blender/danieloza.blend`. This replaces the local scene and both public portrait assets.

```sh
blender --background --factory-startup --python-exit-code 1 --python art/blender/build_portrait.py -- path/to/portrait.jpg
```

All site assets are served locally; the page makes no third-party requests until a visitor follows an external link.

## Positioning

The site is optimized to present a backend-first profile focused on:

- FastAPI services
- AI governance platforms
- AI runtime control planes
- private, self-hostable AI workspaces with bring-your-own providers
- RAG and agentic AI workflow systems
- secure tool access and MCP governance
- auditability and replay workflows
- observability dashboards and quality gates
- operator-facing internal tools
- practical backend systems around AI
- a company-neutral page: work history stays in the CV

The landing page features MCP Security Gateway, MeshKeep and Regulated AI Agent Platform.

## Deploy

Pushes to `main` update [Vercel](https://danieloza.vercel.app/) and [GitHub Pages](https://danieloza.github.io/daniel-danek-portfolio/). Both run `npm ci --include=dev` and `npm run build:site` to rebuild the viewer and publish only `dist/`. Keep asset links relative so both the domain root and the Pages subdirectory work.

The Vercel project `danieloza` uses the GitHub integration and `vercel.json`. GitHub Pages uses `.github/workflows/deploy-pages.yml`, which also supports manual runs.

See `THIRD_PARTY_NOTICES.md` for design inspiration and font/icon licenses.
