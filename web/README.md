# OpenAWS website

The landing page and documentation for [OpenAWS](https://github.com/akram6t/openaws), built with Next.js 14, Tailwind CSS and static export.

```bash
cd web
npm install
npm run dev        # http://localhost:3001
npm run build      # static site in web/out
```

## Structure

| Path | What it is |
|---|---|
| `src/app/page.tsx` | Landing page |
| `src/app/docs/` | Docs layout and the page that renders each guide |
| `content/docs/*.md` | Docs pages, one Markdown file each |
| `src/lib/docs.ts` | Sidebar order (`NAV`) and the Markdown renderer |
| `src/lib/shots.ts` | Screenshot gallery entries |
| `public/screenshots/` | Console screenshots (regenerate with `tests/screenshots.py`) |

## Add a docs page

1. Create `content/docs/my-page.md` with a `title` and `description` in the front matter.
2. Add `{ slug: "my-page", title: "My page" }` to `NAV` in `src/lib/docs.ts`.

## Deploy

- **Vercel**: import the repo and set the root directory to `web`.
- **GitHub Pages**: build with `NEXT_PUBLIC_BASE_PATH=/openaws npm run build` and publish `web/out`.
- Set `NEXT_PUBLIC_SITE_URL` to your domain for correct social preview images.
