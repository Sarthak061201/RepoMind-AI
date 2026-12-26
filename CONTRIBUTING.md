# Contributing

Use the [Windows setup](README.md#windows-quick-start). Check the frontend with FastAPI stopped. Start the API separately for local work. Check the [roadmap](docs/roadmap.md) before proposing a feature. Keep each change small enough to review independently.

- Keep [contracts](docs/data-contracts.md) independent of React, graph packages and transports. Review changes against both modes. Use Node 24's built-in test runner for configuration checks.
- Keep the public build browser-first. Never probe loopback, expose credentials through VITE_ settings or route arbitrary URLs through a proxy. Document any new external requests.

- Suggested branches include `feat/file-explorer`, `fix/cors-origin` and `docs/setup`. Example commits include `fix(api): reject invalid origins` and `docs: clarify local setup`.
- Follow .editorconfig, strict TypeScript and typed PEP 8 Python. Keep settings separate from handlers. Add modules when a feature needs them.
- Run the README validation commands. Add tests for successful requests, invalid input and denied access. Include viewport checks for UI changes. Report limitations and any changed defaults.
- Use synthetic fixtures. Never execute imported code, run its scripts, install its dependencies or publish customer content. Respect ownership, GitHub terms and least privilege. Follow [SECURITY.md](SECURITY.md) for sensitive reports.
- Keep mandatory costs at zero. Avoid trials, tracking, automatic upgrades and paid dependencies. Document optional service limits and privacy implications. Preserve independent operation without AI.
- Review upstream licenses, bundled code, attribution and advisories before adding dependencies. Update both the relevant lockfile and notices. For Python, regenerate the lock with pip freeze from a clean Windows virtual environment containing only the approved development set. Review the diff and repeat installation in a fresh environment. Avoid blanket audit fixes.
- Only submit work you have rights to share. Project licensing requires maintainer approval.
