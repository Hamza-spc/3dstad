#!/usr/bin/env python3
"""Resume the dedicated Pages demo on its original Mac after logout or reboot."""
import fcntl
import json
import os
from pathlib import Path
import re
import subprocess as sp
import time

BASE = Path(__file__).resolve().parents[2]
HOME = Path.home() / "Library/Application Support/3dstad-public"
SITE = "https://wc2030-morocco.pages.dev"
API = "http://127.0.0.1:18082"
READY = "/actuator/health/readiness"
METRICS = "127.0.0.1:49848"
WR = BASE / "website/node_modules/.bin/wrangler"
os.umask(0o077)
os.environ["WRANGLER_SEND_METRICS"] = "false"


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def start(name, args, log, **extra):
    with (HOME / log).open("wb") as output:
        process = sp.Popen(args, cwd=HOME, stdin=sp.DEVNULL, stdout=output,
                           stderr=sp.STDOUT, start_new_session=True, env={**os.environ, **extra})
    (HOME / (name + ".pid")).write_text(str(process.pid))
    return process


def get(url, key=""):
    # The key stays off the command line and redirects are never followed.
    headers = f'header = "X-WC-Gateway: {key}"\nheader = "X-WC-Client: 127.0.0.1"\n' if key else ""
    call = sp.run(["/usr/bin/curl", "-q", "-s", "--max-time", "7",
                   "-w", "\n%{http_code}", "--config", "-", url],
                  input=headers, capture_output=True, text=True)
    body, _, status = call.stdout.rpartition("\n")
    return status, body


def healthy(base, key=""):
    status, body = get(base + READY, key)
    return status == "200" and '"UP"' in body


def wait_for(check, message, process=None, tries=45):
    for _ in range(tries):
        if process and process.poll() is not None:
            break
        if check():
            return
        time.sleep(1)
    raise SystemExit(message)


def resume():
    require((HOME / "site/_worker.js").is_file() and (HOME / "app.env").is_file(),
            "The dedicated public release is missing on this Mac.")
    lock = (HOME / "resume.lock").open("w")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    settings = (HOME / "app.env").read_text()
    key = re.search(r"(?m)^export TIFO_EDGE_KEY=['\"]?([0-9a-f]{64})['\"]?$", settings)
    require(key and SITE in settings and not (HOME / "retired").exists(), "Unexpected deployment configuration.")
    key = key.group(1)
    previous = (HOME / "gateway.env").read_text()
    require("API_ORIGIN=https://" in previous and ".trycloudflare.com\n" in previous,
            "The service has migrated. Leaving it unchanged.")
    status, _ = get(API + "/api/tifo/session")
    if status == "000":
        print("Starting the dedicated public API…", flush=True)
        proc = start("api", ["/bin/bash", BASE / "ops/public/start-api.sh"], "start.log", WC_RUNTIME=str(HOME))
        wait_for(lambda: healthy(API, key), "See start.log and server.log in the private runtime.", proc)
    require(get(API + "/api/tifo/session")[0] == "404" and healthy(API, key),
            "The dedicated API is unavailable or the gateway guard failed. Stopping.")
    log = HOME / "pages-tunnel.log"
    if get("http://" + METRICS + "/ready")[0] == "000":
        print("Opening the dedicated tunnel…", flush=True)
        proc = start("tunnel", [HOME / "cloudflared", "tunnel", "--no-autoupdate",
                     "--protocol", "http2", "--edge-ip-version", "4", "--metrics", METRICS,
                     "--url", API], log.name, TUNNEL_DNS_RESOLVER_ADDRS="1.1.1.1:53")
    else:
        proc = None
    wait_for(lambda: get("http://" + METRICS + "/ready")[0] == "200",
             "Tunnel unavailable. Check pages-tunnel.log.", proc)
    match = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com\b", log.read_text())
    require(match, "No Cloudflare address in the current tunnel log.")
    origin = match.group()
    wait_for(lambda: get(origin + "/api/tifo/session")[0] == "404" and healthy(origin, key),
             "Unable to verify the tunnel. No deployment attempted.", tries=15)
    config = f"API_ORIGIN={origin}\nGATEWAY_KEY={key}\n"
    if config != previous:
        print("Connecting the existing Pages release…", flush=True)
        pending = HOME / "pending.env"
        pending.write_text(config)
        with (HOME / "publish.log").open("wb") as output:
            for command in (["secret", "bulk", pending],
                            ["deploy", HOME / "site", "--branch", "main", "--no-bundle",
                             "--commit-message", "Reconnect public ticket office"]):
                result = sp.run([WR, "pages", *command, "--project-name", "wc2030-morocco"],
                                cwd=HOME, stdin=sp.DEVNULL, stdout=output, stderr=sp.STDOUT)
                require(result.returncode == 0, "Check publish.log and Wrangler sign-in, then retry.")
        pending.replace(HOME / "gateway.env")
    def live():
        status, body = get(SITE + "/api/tifo/session")
        if status != "200" or not body.startswith("{"):
            return False
        info = json.loads(body)
        return info.get("csrf") and not info.get("previewOnly") and healthy(SITE)
    wait_for(live, "The public API did not answer. Check tunnel and deployment logs.", tries=25)
    print("Ticket office available at", SITE)


if __name__ == "__main__":
    resume()
