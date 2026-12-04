# Security policy

## Reporting a vulnerability

Please **don’t open a public issue** for security problems.
Use GitHub’s private reporting instead: this repository → **Security** → **Report a vulnerability**.
You’ll get a reply within a few days.

## How Rizzbox protects your account

- Login attempts are limited per IP **and** in total, so rotating IP addresses doesn't help an attacker.
- Browser hardening headers: no framing (clickjacking), no plugins, no foreign form targets, HSTS.
- `PUBLIC_DEMO=1` makes a copy password-free on purpose. Only use it on a separate demo deployment, never on the one connected to your Instagram.


- **Encrypted secrets:** your Instagram access token and Meta app secret are stored encrypted (AES-256-GCM) with a key derived from `SECRET_KEY`, which never goes in the database.
- **Verified webhooks:** every webhook must carry a valid Meta signature (`X-Hub-Signature-256`). Without a saved app secret, webhooks are refused.
- **Login:** a single admin password, hashed with scrypt. Sessions are signed, `httpOnly`, `SameSite=Lax` cookies, and changing the password logs out every other browser. Login and setup attempts are rate-limited.
- **Claiming a new install:** the first visitor must enter the server’s `SECRET_KEY` before choosing a password, so nobody else can take over a fresh deploy.
- **Cross-site requests:** state-changing API calls from other websites are rejected.
- **Input validation:** all dashboard input is checked with Zod; links must be `http(s)`.

## Your part

- Keep `SECRET_KEY` private and back it up. If it leaks, rotate it and reconnect Instagram.
- Use a strong dashboard password.
- Keep dependencies up to date (Dependabot opens pull requests automatically).
