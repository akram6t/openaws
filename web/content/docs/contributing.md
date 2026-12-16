---
title: Contributing
description: How to contribute to OpenAWS.
---
# Contributing

Contributions are welcome, from typo fixes to whole new service consoles.

## Workflow

```bash
git clone https://github.com/akram6t/openaws.git
cd openaws
git checkout -b feature/my-change
cd localstack-console && npm install && npm run dev
npx tsc --noEmit && npm run build     # make sure it type-checks and builds
git commit -m "feat: my change" && git push origin feature/my-change
```

Then open a pull request. For big changes, please open an issue first so we can talk it through.

## Working on this website

The landing page and these docs live in `web/`, a separate Next.js app.

```bash
cd web
npm install
npm run dev        # http://localhost:3001
npm run build      # static export to web/out
```

Each docs page is a Markdown file in `web/content/docs/`. Add a file, then list it in `NAV` in `web/src/lib/docs.ts`.

## Guidelines

- Match the AWS Console's layout and wording where you can.
- Build create flows as full-page forms with the components in `form.tsx`.
- Add or update a test in `tests/` for new flows.
- Keep pull requests focused on one change.
