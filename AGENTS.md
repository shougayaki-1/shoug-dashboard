# Instructions for coding agents

Read README.md and every file in docs/ before implementing. This repository is public.

## Work protocol
1. Inspect repository and open issues before modifying files. Keep an issue-to-PR trace.
2. Start with development infrastructure and deterministic synthetic fixtures.
3. Apple, Google, and Microsoft implementations must have **independent layouts and component structures** and use the same underlying typed fixture semantics.
4. Divide agent work into separate branches/PRs. Coordinate shared types and tokens first; avoid concurrent writes to common files.
5. Do not claim issues complete without evidence: screenshots, tests, build results, and explicit acceptance checks.
6. Do not auto-merge or deploy with real credentials unless explicitly authorized. Prefer draft PRs and a review checkpoint.
7. Never put real identities, calendar events, IP addresses, domain secrets, credentials, environment variable values, health records or Care Record operational records in commits, screenshots, fixtures, logs or issues.
8. Never infer service health, agent activity or project completion percentage when no authoritative data source is connected. Use mock indicators visibly marked **デモデータ**; use unknown/stale when the source is unavailable.
9. No third-party logos, system fonts, assets or trade dress copied without checking licensing. Design styles are inspirations, not product clones. Official documentation should be cited in research notes.
10. Keep keyboard and screen reader support and reduced-motion behavior. Ensure high contrast, no horizontal/vertical scroll, and meaningful offline/stale status.
11. Make no accidental public exposure of private services. Any future backend API must implement authorization, least privilege and server-side secret storage.
12. Record verified commands (typecheck, test, build, screenshots, visual regression and performance) in each PR.

## Suggested project layout
```text
src/
  domain/          # types, schemas, synthetic fixtures
  features/        # shared non-visual data selectors
  styles/apple/    # distinct Apple-inspired components/layout
  styles/google/   # distinct Google-inspired components/layout
  styles/microsoft/# distinct Microsoft-inspired components/layout
  lab/             # visual comparison tooling
docs/
```

Avoid premature real data integration during Phase 1. If a dependency is unresolved, annotate it in the issue instead of fabricating data or silently relaxing criteria.
