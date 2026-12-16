# OpenAWS tests

Run against a running console (`npm run start`, default http://localhost:3000) wired to LocalStack (or moto) on :4566.

| Script | What it checks |
| --- | --- |
| `e2e.py` | ~310 API calls: full create / read / update / delete flows for S3, DynamoDB, SQS, SNS, IAM, Lambda, Logs, CloudWatch, Secrets Manager, SSM, KMS, EventBridge, Kinesis, Step Functions, CloudFormation, API Gateway, EC2, STS, plus every console page |
| `ui_flows.py` | Drives the UI like a user (Playwright): EC2 launch wizard end to end, S3 create-bucket form |
| `ui_crawl.py` | Opens every page headless and reports JS errors and failed API calls, with screenshots |
| `screenshots.py [base] [outdir] [--no-seed]` | Seeds realistic demo data, then captures the README screenshots (1440x900) with Playwright |

```bash
pip install playwright && python -m playwright install chromium
python tests/e2e.py http://localhost:3000
python tests/ui_flows.py http://localhost:3000
python tests/ui_crawl.py http://localhost:3000 ./shots
```
