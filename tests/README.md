# Portal review tests

These tests use fictional accounts only. They do not sign in to the live Supabase project and they do not read private client records.

1. Start the local site from the repository root:

```bash
python3 -m http.server 8000
```

2. Install Playwright Core if needed, then run:

```bash
node tests/portal-review.js
```

Set `CHROME_PATH` if Chrome is not at `/usr/bin/google-chrome`.
Set `F2C_TEST_BASE` if the local site is not at `http://127.0.0.1:8000`.
