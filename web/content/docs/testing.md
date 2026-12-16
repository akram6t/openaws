---
title: Testing
description: API, UI flow, crawl and screenshot scripts.
---
# Testing

## Deep SDK tests (Node, AWS SDK v3)

`tests/sdk` talks to LocalStack directly, signed as a freshly created IAM user, and runs 430+ steps across 32 suites. It needs only Node 18+ and LocalStack on port 4566. See [AWS SDK and IAM users](/docs/sdk) for what it covers.

```bash
cd tests/sdk && npm install && npm test
```

## Console tests (Python)

The `tests/` folder also holds Python scripts that run against a running console (default `http://localhost:3000`) wired to LocalStack, or to [moto](https://github.com/getmoto/moto) server on port 4566.

| Script | What it checks |
|---|---|
| `e2e.py [base] [sections...]` | Over 300 API flows across 19 services, plus page loads |
| `ui_flows.py [base]` | Drives the UI with Playwright: EC2 launch wizard end to end, S3 create-bucket form |
| `ui_crawl.py [base] [outdir]` | Opens every page headless and reports JS errors and failed API calls, with screenshots |
| `screenshots.py [base] [outdir]` | Seeds realistic demo data, then captures the README and website screenshots |

## Setup

```bash
pip install "moto[server]" playwright
python -m playwright install --with-deps chromium

python -m moto.server -p 4566 &            # or run LocalStack
cd localstack-console && npm run build && npm start &
python tests/e2e.py http://localhost:3000
```

## Before you open a pull request

```bash
cd localstack-console
npx tsc --noEmit
npm run build
```
