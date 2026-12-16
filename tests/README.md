# OpenAWS tests

## `sdk/`: deep AWS SDK v3 tests as an IAM user

Talks to LocalStack directly (no console needed). It creates an IAM user with an access key, switches every client to that user's keys, runs 32 suites (430+ steps: IAM, S3, DynamoDB + Streams, SQS, SNS, Lambda, Logs, CloudWatch, Secrets Manager, SSM, KMS, EventBridge, Scheduler, Kinesis, Firehose, Step Functions, CloudFormation, API Gateway, EC2, Route 53, Resolver, ACM, SES, Redshift, OpenSearch, Config, Tagging, Resource Groups, Transcribe, SWF, Support), cleans up, and deletes the user.

```bash
cd tests/sdk && npm install
npm test                        # all suites
node run.mjs s3 sqs             # some suites
node run.mjs --list
node run.mjs --json report.json
```

Env: `AWS_ENDPOINT_URL` (default `http://localhost:4566`), `AWS_REGION` (default `us-east-1`), `ADMIN_ACCESS_KEY_ID` / `ADMIN_SECRET_ACCESS_KEY` (bootstrap keys, default `test`/`test`). Steps that LocalStack Community can't do (Lambda without Docker, Pro-only features, known emulator gaps) are reported as skipped with the reason. Last full run on LocalStack 4.14.0: 414 passed, 0 failed, 18 skipped.

## Console scripts (Python)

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
