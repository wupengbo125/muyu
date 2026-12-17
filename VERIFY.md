# Verify muyu (木鱼念佛计数)

Executable end-to-end verification workflow for `/home/spark/muyu` (Next.js 16 standalone + Cloudflare D1/R2 with local `node:sqlite` + `MemoryR2` fallback + Vitest). Runs fully isolated on an ephemeral `127.0.0.1` port and in-memory SQLite database. Never touches production D1/R2 or pushes to git.

## 1. Doctor

Run typecheck, full unit/integration test suite, and Next.js standalone production build:

```bash
cd /home/spark/muyu
npx -y pnpm@9.1.0 run typecheck
npx -y pnpm@9.1.0 test
npx -y pnpm@9.1.0 run build
```

## 2. Launch, Drive, and Cleanup

Prepare standalone runtime assets (`.next/static`, `public`, and `migrations`), boot `.next/standalone/server.js` on a free `127.0.0.1` port with isolated credentials, drive all core flows, and guarantee process cleanup on exit:

```bash
cd /home/spark/muyu
set -euo pipefail

rm -rf .next/standalone/.next/static .next/standalone/public .next/standalone/migrations
cp -r .next/static .next/standalone/.next/static
cp -r public .next/standalone/public
cp -r migrations .next/standalone/migrations

python3 - << 'PY'
import http.cookiejar, json, os, socket, subprocess, time, urllib.error, urllib.request

with socket.socket() as s:
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]

base = f"http://127.0.0.1:{port}"
env = os.environ.copy()
env.update({
    "PORT": str(port),
    "HOSTNAME": "127.0.0.1",
    "common_username": "verify_main",
    "common_password": "verify_password_123",
    "SESSION_SECRET": "verify-secret-key-at-least-32-chars-long",
})

proc = subprocess.Popen(
    ["node", "server.js"],
    cwd="/home/spark/muyu/.next/standalone",
    env=env,
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
)

def req(opener, method, path, data=None, headers=None):
    r = urllib.request.Request(f"{base}{path}", data=data, method=method, headers=headers or {})
    try:
        with opener.open(r, timeout=5) as resp:
            return resp.status, dict(resp.headers.items()), resp.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers.items()), e.read()

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

try:
    anon = urllib.request.build_opener(NoRedirect())
    for _ in range(40):
        try:
            st, _, _ = req(anon, "GET", "/login")
            if st == 200:
                break
        except Exception:
            time.sleep(0.25)
    else:
        raise RuntimeError(f"Server failed to start: {proc.stderr.read().decode()}")
    print(f"SERVER_READY {base}")

    # Feature 1: Auth gate, reserved admin username, login, and cross-user isolation
    st, _, _ = req(anon, "GET", "/api/counters")
    assert st == 401, f"Unauth /api/counters expected 401, got {st}"

    st, _, _ = req(
        anon, "POST", "/api/auth/register",
        data=json.dumps({"username": "lingshan86", "password": "attackerpassword"}).encode(),
        headers={"Content-Type": "application/json"},
    )
    assert st == 409, f"Reserved admin username expected 409, got {st}"

    cj_a = http.cookiejar.CookieJar()
    user_a = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj_a))
    st, _, _ = req(
        user_a, "POST", "/api/auth/login",
        data=json.dumps({"username": "verify_main", "password": "verify_password_123"}).encode(),
        headers={"Content-Type": "application/json"},
    )
    assert st == 200, f"Main login failed: {st}"

    cj_b = http.cookiejar.CookieJar()
    user_b = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj_b))
    st, _, _ = req(
        user_b, "POST", "/api/auth/register",
        data=json.dumps({"username": "verify_bob", "password": "bob_password_123"}).encode(),
        headers={"Content-Type": "application/json", "cf-connecting-ip": "10.0.0.2"},
    )
    assert st == 200, f"Second user register failed: {st}"
    print("CHECK_AUTH_AND_ISOLATION: OK")

    # Feature 2: Authenticated SSR page shells
    for route in ["/", "/practices", "/journey", "/discover", "/settings"]:
        st, _, body = req(user_a, "GET", route)
        assert st == 200 and b"__next_error__" not in body, f"Route {route} failed: {st}"
    print("CHECK_PAGE_SHELLS: OK")

    # Feature 3: Practices, wishlists, and cross-account ownership guard
    st, _, body = req(
        user_a, "POST", "/api/practices",
        data=json.dumps({"name": "Verify Practice", "prompts": ["Focus"], "target": 100, "targetKind": "count"}).encode(),
        headers={"Content-Type": "application/json"},
    )
    assert st in (200, 201), f"Create practice failed: {st} {body}"
    parsed = json.loads(body)
    pid = parsed["id"] if "id" in parsed else parsed["practice"]["id"]

    st, _, _ = req(
        user_b, "POST", f"/api/practices/{pid}",
        data=json.dumps({"action": "zero"}).encode(),
        headers={"Content-Type": "application/json"},
    )
    assert st == 404, f"Cross-account reset expected 404, got {st}"

    st, _, body = req(
        user_a, "POST", "/api/wishlists",
        data=json.dumps({"name": "Verify List", "practiceIds": [pid]}).encode(),
        headers={"Content-Type": "application/json"},
    )
    assert st in (200, 201), f"Create wishlist failed: {st} {body}"
    print("CHECK_PRACTICES_AND_WISHLISTS: OK")

    # Feature 4: Chant taps, counters rounds_done, and journey stats
    st, _, body = req(
        user_a, "POST", f"/api/counters/{pid}/taps",
        data=json.dumps({"event_id": "verify-tap-1", "delta": 10, "seconds": 60, "date": "2026-12-15"}).encode(),
        headers={"Content-Type": "application/json"},
    )
    assert st == 200 and json.loads(body).get("applied") is True, f"Taps failed: {st} {body}"

    st, _, body = req(user_a, "GET", "/api/counters")
    assert st == 200
    hit = next((c for c in json.loads(body)["counters"] if c["id"] == pid), None)
    assert hit is not None and "rounds_done" in hit, f"rounds_done missing: {hit}"

    st, _, body = req(user_a, "GET", "/api/journey?tz=Asia/Shanghai")
    assert st == 200 and json.loads(body).get("seconds", 0) >= 60, f"Journey failed: {st} {body}"
    print("CHECK_CHANT_AND_JOURNEY: OK")

    # Feature 5: Discover publish + image MIME allowlist and security headers
    st, _, _ = req(
        user_a, "POST", f"/api/practices/{pid}",
        data=json.dumps({"action": "publish"}).encode(),
        headers={"Content-Type": "application/json"},
    )
    assert st == 200, f"Publish failed: {st}"
    st, _, body = req(user_b, "GET", "/api/discover")
    assert st == 200 and pid in body.decode("utf-8", errors="ignore"), f"Discover missing published item"

    def multipart(field_counter, filename, content_type, payload_bytes):
        boundary = "----MuyuVerifyBoundary7MA4YWxkTrZu0gW"
        parts = [
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"counter_id\"\r\n\r\n{field_counter}\r\n".encode(),
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\nContent-Type: {content_type}\r\n\r\n".encode() + payload_bytes + b"\r\n",
            f"--{boundary}--\r\n".encode(),
        ]
        return b"".join(parts), f"multipart/form-data; boundary={boundary}"

    mp_body, mp_ct = multipart(pid, "xss.html", "text/html", b"<script>alert(1)</script>")
    st, _, _ = req(user_a, "POST", "/api/images", data=mp_body, headers={"Content-Type": mp_ct})
    assert st == 400, f"HTML upload expected 400, got {st}"

    mp_body, mp_ct = multipart(pid, "ok.png", "image/png", b"\x89PNG\r\n\x1a\n")
    st, _, body = req(user_a, "POST", "/api/images", data=mp_body, headers={"Content-Type": mp_ct})
    assert st == 201, f"PNG upload expected 201, got {st}"
    img_url = json.loads(body)["url"]

    st, hdrs, _ = req(user_a, "GET", img_url)
    hdrs_low = {k.lower(): v for k, v in hdrs.items()}
    assert st == 200
    assert hdrs_low.get("x-content-type-options") == "nosniff"
    assert "default-src 'none'" in hdrs_low.get("content-security-policy", "")

    st, _, _ = req(user_b, "GET", img_url)
    assert st == 404, f"Cross-user image read expected 404, got {st}"
    print("CHECK_DISCOVER_AND_IMAGES: OK")

    print("ALL_E2E_CHECKS_PASSED")
finally:
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()
    print("CLEANUP_OK")
PY
```

## 3. Evidence Required

- `npx -y pnpm@9.1.0 run typecheck` exits `0`
- `npx -y pnpm@9.1.0 test` passes all tests with `0` failures
- `npx -y pnpm@9.1.0 run build` exits `0`
- Live output includes `CHECK_AUTH_AND_ISOLATION: OK`, `CHECK_PAGE_SHELLS: OK`, `CHECK_PRACTICES_AND_WISHLISTS: OK`, `CHECK_CHANT_AND_JOURNEY: OK`, `CHECK_DISCOVER_AND_IMAGES: OK`, `ALL_E2E_CHECKS_PASSED`, and `CLEANUP_OK`

## Gotchas

- `pnpm` is not on default PATH in this environment; invoke via `npx -y pnpm@9.1.0`.
- Next.js standalone runs from `.next/standalone`, so copy `.next/static`, `public`, and `migrations` into `.next/standalone/` before booting `node server.js`.
- Authenticated requests to `/login` return `307` redirect to `/`; check `/login` unauthenticated for `200`.
