#!/bin/bash
# Runs inside LocalStack once it is ready. Creates a few demo resources.
set -e
awslocal s3 mb s3://demo-bucket || true
echo '{"hello":"localstack"}' > /tmp/hello.json && awslocal s3 cp /tmp/hello.json s3://demo-bucket/samples/hello.json
awslocal dynamodb create-table --table-name demo-users --attribute-definitions AttributeName=pk,AttributeType=S \
  --key-schema AttributeName=pk,KeyType=HASH --billing-mode PAY_PER_REQUEST || true
awslocal dynamodb put-item --table-name demo-users --item '{"pk":{"S":"u1"},"name":{"S":"Akram"},"role":{"S":"admin"}}'
awslocal sqs create-queue --queue-name demo-queue || true
awslocal sns create-topic --name demo-topic || true
awslocal ssm put-parameter --name /demo/app/env --type String --value dev --overwrite
awslocal secretsmanager create-secret --name demo/db --secret-string '{"user":"admin","password":"s3cret"}' || true
echo "Seed complete"
