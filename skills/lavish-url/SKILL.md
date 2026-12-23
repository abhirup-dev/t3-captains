---
name: lavish-url
description: "Use when the user explicitly invokes /lavish-url to annotate a page with a T3 captain."
user-invocable: true
---

# /lavish-url

Use Crit as the local review backend. Pass the user-supplied HTTP or HTTPS URL as one quoted argument to `crit`. Follow the Crit review skill. Delegate the blocking review session to an authorized worker, with instructions to send back the local review URL and decisions. Keep it on loopback. Do not publish, bypass authentication or install missing software. Explain if Crit is unavailable. This does not provide FirstMate’s Lavish service.
