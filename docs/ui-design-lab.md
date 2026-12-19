# UI Design Lab — Three independent directions

## Shared scenario
Design an unattended, zero-scroll Japanese dashboard showing one snapshot simultaneously across: clock/weather, calendar/study, development/AI agents, media/rendering, infrastructure/alerts. Same data, same semantic priority, same information coverage. Distinct renderers, not CSS recolors.

## A. Apple-inspired
- Inspiration: Apple Human Interface Guidelines and contemporary translucent layering principles.
- Spacious spatial hierarchy, typographic restraint, large core metric, subtle depth; translucent surfaces only if readable and GPU costs stay acceptable.
- Challenge: Fit all mandatory information without sacrificing distance legibility.
- Do not clone Apple's native widgets or bundle proprietary assets/fonts.

## B. Google-inspired
- Inspiration: Material Design 3 / Material 3 Expressive.
- Tonal surfaces with meaningful semantic color, expressive shape language, responsive card rhythm and accessible hierarchy.
- Challenge: Preserve consistent status semantics and avoid too many distracting accent colors.
- Use original components rather than copyrighted screenshots.

## C. Microsoft-inspired
- Inspiration: Fluent 2.
- Crisp grid structure, efficient metadata alignment, restrained elevation/overlay, high-density but scan-friendly grouping.
- Challenge: Avoid microtext and dense unreadable tables from 1–2m.
- Do not clone Windows widgets or include proprietary imagery.

## Lab UX
- URL or explicit preview selector chooses design; kiosk view contains no theme selector.
- Identical dataset across designs, including normal, warning, all-unavailable, and high-content-density fixtures.
- Fixed viewport screenshot capture; capture true ChromeOS effective CSS viewport on target device.
- Each style can be previewed without backend credentials.
- Key statuses and timestamps visible even when data is stale.
- Provide documentation recording reference design guidelines and rationale for key design decisions.

## Deliverables
3 working renderers, 3 screenshots (normal plus warning recommended), comparison preview, design rationale notes, automated tests and measured performance. Human review before selecting a winner.

## Review anti-patterns
Same card grid plus new border radius is not an independent design. A separate tab is not a substitute for the one-screen overview. Sample numbers must never be presented as live.
