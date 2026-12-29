# CampusHub design language — Campus Print (web and future Flutter)
Revision 1 · 2026-12-28 · Owner selected Astra direction; implementation is web-first. This is an implementation reference, not a product specification, affiliation decision, readiness certificate or a Flutter rewrite. Source of truth for the current web visual system: `src/app/globals.css`, `student.css`, `workspaces.css`, `campus-print.css`, `symbols.css`, and the UI primitives in `src/components/ui/`. Preserve the approved same CampusHub brand across universities; show university name and scoped content from the actual app. Do not invent additional student permissions, XP, ticketing, notification or sponsor features for visual parity.

## Design direction
Student-life campus editorial/poster energy, clean solid colour and joyful original illustration. Light first; dark opt-in. Keep one clear primary action, generous white space, rounded cards and strong campus identity; preserve legible typed states and existing functional read/authority boundaries. Campus Home uses the prominent blue poster with local photographic cutout, lemon headline/accent and sticky mobile campus navigation; the secondary regions remain quieter and information-led. Avoid turning admin, privacy and moderation into marketing surfaces. No unrelated branding or actual university names/photos in fictional demos.

## Semantic tokens
| Role | Light | Dark |
|---|---:|---:|
| Canvas | #f8f8f5 | #10131f |
| Paper/surface | #ffffff | #1b2031 |
| Ink/heading | #15172b | #f6f7ff |
| Body text | #38425d | #d0d6ea |
| Muted readable text | #57617b | #acb6d2 |
| Divider | #dfe3ee | #343c56 |
| Field outline | #8992a9 | #7885a5 |
| Accent/action link/focus | #3044ce | #abbaff |
| Accent wash | #e8edff | #2a3462 |
| Success/participation wash | #d9f5e9 | #143e36 |
| Success readable text | #096044 | #86efc8 |
| Caution wash | #fff0c6 | #403320 |
| Caution readable text | #764300 | #ffda86 |
| Attention wash | #ffe4d5 | #4b2d29 |
| Attention readable text | #973816 | #ffb294 |
| Lavender highlight | #e7dfff | #382d59 |
| Poster blue | #3045da | #3045da |
| Poster lemon | #f6fa56 | #f6fa56 |
| Primary filled action | #3449d7 | #3449d7 |
| Primary filled action text | #ffffff | #ffffff |

Dark mode also remaps existing slate/sky/amber/teal/emerald/red/violet utilities as in `globals.css`; use paired foreground/background semantic values rather than copying raw Tailwind colours into Flutter. Recheck normal text contrast (4.5:1 minimum) and large text/UI focus (as applicable) on actual rendered surfaces; do not infer universal accessibility from the palette. Status MUST include a readable text label, not just a colour. Never recolour a warning or private/not-ready notice in a way that obscures meaning.

## Typography and spacing
- DM Sans variable (local `public/dm-sans.woff2`, included SIL OFL text); use for native UI/readable body and controls. Anton regular (local `public/anton.woff2`, included SIL OFL text) for poster hero and selected expressive page headings only, not long forms, body text or private records.
- Body defaults around 16 CSS px/1rem; main headings compact 1.85–2.6rem, 1.18 line height; poster headline uses a responsive larger size and limited rotation. Keep user system text scaling; no truncation of meaningful status or label. Native Flutter equivalents should use textScaleFactor/platform accessibility scaling, not forcibly match CSS px.
- Radius: small badge .5–.65rem; form/controls .75–.9rem; cards ~1.15rem; feature cover 1.15–1.5rem. Light subtle elevation and thin borders; no excessive gradients/glass. 44 CSS px minimum standard target (Flutter 48dp recommended interaction-sized target). Typical page gutter 1rem mobile / 1.5rem+ desktop, content around 71rem maximum for home/events and smaller bounded forms.
- Assets: `campus.webp` original campus illustration, `class.webp` original photographic cutout, `stickers.webp` original decorative sprite per Astra delivery. Local, not external network. Use as decoration, do not identify pictured people/universities; never use as evidence of real students, endorsements or real campus. Preserve typography licenses and asset provenance; future Flutter bundling requires equivalent checked local asset licensing and scale/crop behavior.

## Responsive behavior and interaction
- Desktop: visible horizontal nav, campus Home poster and two-column updates/highlights where both are available; dates, descriptions, titles and current status stay visible. Wide calendar/agenda adapts to two columns when appropriate. Forms and admin tools use bounded readable cards rather than dense unbounded dashboards.
- Mobile: normal 301px+ through approximately 50rem width, adequate height, fixed bottom primary campus nav with reserved bottom space and safe-area inset, icon + visible label; current page has text/colour/selection state. Profile/quiz actions exist only where current permitted feature flags provide them. Compact headers use circular 44px switch/sign-out icon controls with accessible names. Never create unconditional navigation to a private route merely for design parity.
- With narrow effective available width (app container below19rem, including enlarged text 320/200%), nav returns inline and wraps; decorative photo/sticker may hide, headers/labels remain visible, no horizontal page scroll. At below22rem suppress the event-ticket decorative sticker and release its reserved status margin. At below19rem yield redundant nested event gutters to readable whole-word labels and controls; remove the Events heading sticker rather than breaking the heading. Keep enlarged text. Flutter must test 320dp + 200% scale, not force fixed tabs over text; equivalent safe area and scroll padding.
- Theme switch has accessible role switch, name "Dark mode", checked state; light default, optional persistent device preference only (web localStorage `campushub-theme`), no server/student tracking or permission change. Native Flutter preference is local only; failures still leave usable default. Theme does not alter actual state.
- Preserve keyboard tab order, visible focus outline, actual labels and live status. Primary nav current page, search clear/empty/partial, publication confirmation, RSVP private own record, quiz recovered award, guest/verified membership and anonymous poll receipts retain existing text and action semantics. Keep motion decorative: entrance .32s, control transitions .17s, celebration ~.7–1s only after a real confirmation; reduced motion disables animation/transitions, no extra state/XP/awards implied. Never play celebration for merely reread/recovered result as if a new award. No autoplay sound.
- Student-facing event card "Going"/"Interested"/"Withdrawn" is not proof of payment/seat reservation. Event ticket styling is presentation only. Existing RSVP exactly one award per eligible event; no new pricing, fee, capacity or QR ticket behavior added by this design. My responses remains the current own confirmed existing bounded listed Events view, not an attendee list or entire history.
- All UI controls continue using the existing signed app actions, tenant and role checks. Data/private scopes are not design tokens. Keep local fictional warnings; never present a simulated screen as verified live institutional onboarding.

## Portability and acceptance
Future Flutter should copy semantic tokens, typography, responsive layout rules and interaction patterns using native components; no new app/framework implementation required now. Reuse established backend/service contracts and typed status names. Preserve semantic reading order; visual order changes must not make keyboard focus invisible. Check actual entry journeys through native controls on small/large physical devices, real font scaling, VoiceOver/TalkBack, reduced motion, dark/contrast, slow network and app-specific platform back. Existing Chrome evidence is local fictional browser emulation, not physical/AT or release coverage. See project continuity for exact source manifest, receipts, review gaps and Student Affairs demo. No release without existing institutional/privacy/authority/operational gates.

## Shared native controls
The `src/components/ui/campus-controls.tsx` composition layer is the repeatable implementation of these controls, not a new theme. Keep the current stylesheet tokens, CSS hooks and artwork. Each primitive emits a single native element. It deliberately owns presentation only: the calling route supplies the actual server action or destination, `type`, identifiers, labels, focus and announcements, field values and validation, and pending/disabled authority.

- `CampusButton`: choose the existing filled, outline, compact, collection search or quiet underline style. Keep actions as native buttons and navigation as links. Reuse the quiet style for secondary actions; don’t add another filled primary where there wasn’t one.
- `CampusInput`, `CampusSelect`, `CampusTextarea` and `CampusLabel`: use the common form style or the existing collection filter field. Preserve the visible association (`htmlFor/id` or a wrapping label), name, default/controlled value, requirements, error description and keyboard order. Hidden form fields and special checkboxes stay native in their existing layout.
- `CampusCard` uses the existing paper treatment while retaining the caller’s section, article or list-item element. `CampusStatus` renders the same paragraph or pill; the caller must provide the readable text and only announce changes where appropriate.
- `CampusPager` wraps existing cursor links or forms in a named navigation region. It never generates pages, fetches data or interprets cursors. Keep the existing desktop calendar’s native table semantics; this pass does not replace cards or the student-membership list with a grid, or introduce a new dialog.

First adoption: Student memberships (filters, statuses, page changes), student/publisher proposal forms and review panels, Events browse (search/cards/paging) and Notifications (read/preferences buttons, visible receipt state and paging). Do not add a visual variant for a permission. Test representative native interactions in light and dark with keyboard focus and at a narrow viewport before applying these recipes more broadly.
