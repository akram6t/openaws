#!/usr/bin/env python3
"""Headless UI crawl: open every console page, record JS errors, failed API calls, and screenshots.
Usage: python3 work/ui_crawl.py [base] [outdir]"""
import json, os, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/shots"
os.makedirs(OUT, exist_ok=True)
PAGES = ["/", "/s3", "/s3/create", "/s3/settings", "/s3/access-points", "/s3/demo-bucket", "/dynamodb", "/dynamodb/demo-table", "/lambda", "/sqs", "/sns", "/iam",
         "/logs", "/cloudwatch", "/secretsmanager", "/ssm", "/kms", "/events", "/kinesis", "/stepfunctions", "/cloudformation", "/apigateway", "/ec2",
         "/explorer", "/resources", "/accounts", "/system", "/docs", "/services/route53", "/services/sts"]

report = {}
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-proxy-server"])
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    for path in PAGES:
        pg = ctx.new_page()
        errs, apis = [], []
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)[:200]))
        pg.on("console", lambda m: m.type == "error" and errs.append("console: " + m.text[:200]))
        def on_resp(r):
            if "/api/" in r.url and r.status >= 400:
                try: body = r.text()[:200]
                except Exception: body = ""
                apis.append(f"{r.status} {r.request.post_data[:120] if r.request.post_data else r.url} -> {body}")
        pg.on("response", on_resp)
        try:
            pg.goto(BASE + path, wait_until="networkidle", timeout=30000)
            pg.wait_for_timeout(800)
            pg.screenshot(path=f"{OUT}/{path.strip('/').replace('/', '_') or 'home'}.png", full_page=False)
        except Exception as e:
            errs.append("nav: " + str(e)[:200])
        report[path] = {"errors": errs, "api_failures": apis}
        pg.close()
    b.close()

bad = {k: v for k, v in report.items() if v["errors"] or v["api_failures"]}
print(f"{len(PAGES) - len(bad)}/{len(PAGES)} pages clean")
print(json.dumps(bad, indent=1))
