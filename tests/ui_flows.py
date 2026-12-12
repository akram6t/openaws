#!/usr/bin/env python3
"""Interactive UI flows driven like a user (Playwright). Usage: python3 work/ui_flows.py [base]"""
import json, sys, time, urllib.request
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
SFX = str(int(time.time()))[-5:]
urllib.request.install_opener(urllib.request.build_opener(urllib.request.ProxyHandler({})))
OUT = []

def api(svc, op, inp=None):
    r = urllib.request.Request(BASE + "/api/aws", data=json.dumps({"service": svc, "operation": op, "input": inp or {}}).encode(), headers={"content-type": "application/json", "x-ls-endpoint": "http://localhost:4566"})
    return json.loads(urllib.request.urlopen(r).read()).get("data", {})

def check(name, cond, detail=""):
    OUT.append((name, bool(cond), detail))

def flow_ec2(pg):
    pg.goto(BASE + "/ec2/launch", wait_until="networkidle")
    pg.get_by_placeholder("e.g. My Web Server").fill(f"web-{SFX}")
    pg.get_by_role("button", name="Ubuntu").click()
    pg.get_by_role("button", name="Create new key pair").click()
    pg.get_by_placeholder("Enter key pair name").fill(f"kp-{SFX}")
    with pg.expect_download():
        pg.locator("div[role=dialog], .fixed").get_by_role("button", name="Create key pair").last.click()
    pg.wait_for_timeout(800)
    pg.get_by_role("button", name="Add security group rule").click()
    pg.get_by_role("button", name="Advanced details").click()
    pg.get_by_placeholder("#!/bin/bash").fill("#!/bin/bash\necho hi")
    pg.get_by_role("button", name="Launch instance").click()
    pg.get_by_text("Successfully initiated launch").wait_for(timeout=15000)
    txt = pg.get_by_text("Successfully initiated launch").inner_text()
    check("ec2 launch success banner", "i-" in txt, txt[:120])
    inst = [i for r in api("ec2", "DescribeInstances").get("Reservations", []) for i in r["Instances"] if any(t["Value"] == f"web-{SFX}" for t in i.get("Tags", []))]
    check("ec2 instance tagged", inst, str(len(inst)))
    if inst:
        i = inst[0]
        check("ec2 key pair attached", i.get("KeyName") == f"kp-{SFX}", i.get("KeyName"))
        groups = i.get("SecurityGroups") or (i.get("NetworkInterfaces") or [{}])[0].get("Groups") or [{}]
        sg = groups[0].get("GroupId")
        perms = api("ec2", "DescribeSecurityGroups", {"GroupIds": [sg]}).get("SecurityGroups", [{}])[0].get("IpPermissions", []) if sg else []
        check("ec2 SG has SSH+HTTP", sorted(p.get("FromPort") for p in perms) == [22, 80], str([p.get("FromPort") for p in perms]))
    pg.get_by_role("button", name="View all instances").click()
    pg.wait_for_url("**/ec2")
    pg.get_by_text(f"web-{SFX}").first.wait_for(timeout=10000)
    check("ec2 list shows instance", True)
    pg.goto(BASE + "/ec2?tab=amis", wait_until="networkidle")
    check("ec2 AMIs tab renders", pg.get_by_text("AMI ID").count() > 0)

def flow_s3(pg):
    b = f"ui-bucket-{SFX}"
    pg.goto(BASE + "/s3/create", wait_until="networkidle")
    pg.get_by_placeholder("myawsbucket").fill(b)
    pg.get_by_text("Enable", exact=True).first.click()  # versioning
    pg.get_by_role("button", name="Create bucket").last.click()
    pg.wait_for_url("**/s3**", timeout=15000)
    pg.wait_for_timeout(1000)
    v = api("s3", "GetBucketVersioning", {"Bucket": b})
    check("s3 bucket created via form", any(x["Name"] == b for x in api("s3", "ListBuckets").get("Buckets", [])))
    check("s3 versioning enabled via form", v.get("Status") == "Enabled", str(v.get("Status")))

with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-proxy-server"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    for f in (flow_ec2, flow_s3):
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        try: f(pg)
        except Exception as e:
            check(f.__name__ + " crashed", False, str(e)[:300]); pg.screenshot(path=f"/tmp/{f.__name__}_fail.png", full_page=True)
        if errs: check(f.__name__ + " JS errors", False, "; ".join(errs))
        pg.close()
    br.close()
fails = [o for o in OUT if not o[1]]
print(f"{len(OUT) - len(fails)}/{len(OUT)} UI checks passed")
for o in OUT: print("PASS" if o[1] else "FAIL", o[0], "-", o[2])
