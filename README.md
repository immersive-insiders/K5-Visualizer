# Graphs that need a third dimension

An interactive K₅ visualizer built with Vite, React, and TypeScript. A slider
morphs the complete graph on 5 vertices between a crossing-free 3D embedding and
the flat 2D pentagon drawing where the crossings become unavoidable. Drag to
rotate; in 3D the edges show over/under depth, so you can see they never truly
cross.

## Run locally

Requires Node.js 18+.

```bash
npm install
npm run dev      # start the dev server (http://localhost:5173)
npm run build    # type-check and build to dist/
npm run preview  # preview the production build
```

## Deploy to GitHub Pages

This repo ships with a workflow at `.github/workflows/deploy.yml` that builds and
publishes automatically.

1. Create a new GitHub repo and push this project to the `main` branch:
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
2. In the repo, go to **Settings -> Pages** and set **Source** to
   **GitHub Actions**.
3. Push to `main` (or click **Run workflow** under the Actions tab). When it
   finishes, your site is live at
   `https://<your-username>.github.io/<your-repo>/`.

`vite.config.ts` uses `base: './'`, so assets load correctly from that subpath
without further changes. If you serve from a custom domain at the root, you can
leave it as is.

### Alternative: one-off manual deploy

If you would rather not use Actions, you can publish the built `dist/` folder
with any static host (Netlify, Vercel, Cloudflare Pages, or the `gh-pages`
package). For example with `gh-pages`:

```bash
npm install -D gh-pages
npx gh-pages -d dist   # after npm run build
```
