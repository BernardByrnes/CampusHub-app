# CampusHub design language — Campus Print V2 (web and future Flutter)

[Jump to the V2 proposal](#campus-print-v2--isolated-proposal) · Isolated design review, 29 December 2026

## Approved Campus Print foundation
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

## Campus Print V2 · isolated proposal

**29 December 2026 · Design review only.** The sections above describe the existing application. The new examples live in `design/campus-print-v2/`. They have no routes, mutations, access checks or production imports into the app. The app still owns identity, availability, membership checks, moderation and every final result. Approval is required before adoption. Preserve Astra’s Home poster, solid fills, original sprites, compact mobile navigation and existing light/dark behaviour.

### Typography

Keep the two checked local faces. Load DM Sans variable once for readable words and numerals. Use Anton regular for a short poster line when it earns its place. Use sentence case for forms and labels. Never simulate a heavier Anton weight. Keep the text legible while a face loads, with system sans-serif and Impact/display fallbacks. The existing versioned files are `dm-sans.b5f52e5eba8007b1.woff2` (35,512 bytes) and `anton.5868ee5347e6afb5.woff2` (19,640 bytes) in `public/campus-static/`. Keep the two SIL OFL files with redistributions.

The class for each role is `.cp-<role>`. Sizes below are reference CSS pixels at a 16px root. CSS uses rem. Desktop styles start at 50rem. Effective container width controls the layout separately. A line-height is a multiplier. Tracking is in em.

| Role | Family | Mobile / desktop | Weight | Line height | Tracking |
| --- | --- | ---: | ---: | ---: | ---: |
| display | Anton | 46 / 76 | 400 | 1.04 | -0.014 |
| h1 | DM Sans | 32 / 44 | 850 | 1.12 | -0.05 |
| h2 | DM Sans | 24 / 30 | 800 | 1.18 | -0.04 |
| h3 | DM Sans | 20 / 23 | 760 | 1.24 | -0.03 |
| h4 | DM Sans | 17 / 19 | 735 | 1.3 | -0.02 |
| body | DM Sans | 16 / 17 | 450 | 1.52 | 0 |
| label | DM Sans | 15 / 16 | 720 | 1.32 | -0.012 |
| caption | DM Sans | 13 / 14 | 550 | 1.45 | 0.006 |
| numbers | DM Sans | 26 / 36 | 800 | 1.12 | -0.035 |
| button | DM Sans | 16 / 16 | 740 | 1.3 | -0.012 |
| navigation | DM Sans | 14 / 15 | 680 | 1.32 | -0.012 |

Use H1 once per screen, then H2 for sections, H3 for cards within a section and H4 for grouped details. Visual style does not determine semantic level. Labels remain visible above fields. Captions support other text. Use tabular numerals for comparable times, scores and counts. Short poster headlines can scale with card width. In very narrow space stack the art above the words and let the words wrap. Preserve normal body copy and all necessary information at large text sizes.

### Event illustration kit

All seven files in `assets/` share a transparent 200 × 180 SVG viewBox. A cream contour holds the silhouette against light and dark surfaces. Ink outlines, halftone shadows and a limited colour set echo the original Astra sprite. The orbiting football is a vector refinement. Keep the whole drawing visible with contain fit. Never crop a crown tip or shrink labels to fit. The illustration is decorative beside a visible category name. The following IDs are design keys only, with no implied database or API mapping.

| Visual key | Asset | Visible label | Motif |
| --- | --- | --- | --- |
| `pageants` | `event-pageants.svg` | Pageants & Talent Shows | Crown and gem |
| `music` | `event-music.svg` | Music & Arts | Boombox and note |
| `culture` | `event-culture.svg` | Culture & Social | Drum and beaters |
| `clubs` | `event-clubs.svg` | Clubs, Debates & Competitions | Debate bubbles and star |
| `careers` | `event-careers.svg` | Careers, Workshops & Hackathons | Laptop and lightning |
| `sports` | `event-sports.svg` | Sports | Orbiting football |
| `other` | `event-other.svg` | Other / Custom Event | Ticket and plus |

**Picker.** Use `CategoryPicker` inside the caller’s form with a unique native name, visible legend, `value={{id,custom}}`, `onChange`, required/disabled and explicit error strings. Start at null for a new required choice. The gallery preselects a fictional example only. One fieldset, one radio group and seven complete tap targets. Use the check, outline and native checked state together. Keep the group’s arrow navigation. Tab reaches the required custom input only for Other. Its native name appends `Custom` to the group name. Trim and validate in the caller. The picker clears stale custom text on category change. Keep the field mounted while correcting errors. Use the existing application’s validation rules and an announced summary for blocked submission.

A picker under 17rem uses one column, below 32rem it uses two, otherwise three. Other spans the row. Avoid nested selection menus. For filtering, `CategoryFilters` adds an unfiltered null choice. Filter the permitted loaded subset only. Keep the label and check space stable. `EventCard` uses the same `CategoryArt`, an optional explicit heading level, and supplied day, time and venue strings. Pass authored short top and bottom poster lines. For arbitrary long titles, retain the full title in a normal heading and place the illustration beside it. Keep localized times, sponsorship markers, status and current access semantics. The ticket silhouette carries no entry entitlement.

### Feedback contract

Use paired colours in `tokens.json` and `tokens.css`. V2 strengthens the field edge (#747e96 / #8996b7) and adds dedicated error ink (#9b223d / #ffc0cc) with pale rose / wine surfaces. The primary button stays white on cobalt. Use paper for forms and body text for instructions. Leave accent blue for focus, active choices and actionable information. Use 4, 8, 12, 16, 20, 24, 32, 40 and 48 units of spacing. Prefer 13px control and 20px card radii. Use 48px touch targets for new controls, retaining the 44px minimum for compact existing actions. Pair every status with words and a recognizable icon or shape. No database text, exception messages or identifiers appear in error copy.

| Situation | Presentation and action | Focus and announcement |
| --- | --- | --- |
| Field issue | `FieldError` with a short correction such as “Enter an event name.” Keep the entered text. | Visible label, aria-invalid on the text field and aria-describedby pointing to the error. |
| Blocked submit | `ErrorSummary` lists links to invalid controls in form order. | Mount with a fresh key per failed submit, focus once, then leave focus in the field during editing. |
| Success | Mint `Notice` with check and a named result. | Announce a new confirmed state politely once. Keep important receipts inline. |
| Toast | `Toast` with a brief update and dismiss control. | Use its persistent status region. Avoid duplicate announcements, timers and focus theft. Restore focus if the dismiss button disappears. |
| Information / warning | Info circle on blue wash or triangle on amber. State what changed and how to proceed. | Static guidance is ordinary content. A time-critical new problem can use alert. |
| Empty | `EmptyState` with matching art, a specific explanation and a recovery action. | Show only after a successful empty result. Preserve context when changing filters. |
| Loading | `EventSkeleton` with static blocks and readable loading text. | Announce status outside a busy results region. Replace promptly when data resolves. |
| Offline / retry | Offline icon, explain the interruption, offer “Try again”, then show the retry label. | Keep edits. Prevent duplicate actions. Retry reads only when safe. Never infer a write succeeded. |
| Disabled | Real disabled control, lock and a visible explanation. | Associate the reason via aria-describedby. Never make access depend on colour or hover. |
| Confirmation | Controlled native `ConfirmDialog`, specific consequence and named action. | Start on the safe option. Escape cancels, focus stays inside, close returns focus to the invoker. Keep the dialog mounted for exit. |

### Motion audit and adoption

Daily tasks favour restraint. Change text, state, focus and availability synchronously. Use the following CSS durations from `tokens.css` or the same integers in `tokens.json`. Standard easing uses cubic Bézier (0.2, 0, 0, 1), entrance (0.16, 1, 0.3, 1), exit (0.4, 0, 1, 1).

| Trigger | Existing observation | Proposed V2 treatment |
| --- | --- | --- |
| Repeated navigation | `globals.css` applies 320ms arrival to many regions. `campus-print.css` pops the active icon to 120%. | Keep content still. Transition only the selected control or check for 120ms with standard easing. Tap feedback can move 1px for 80ms. |
| Pick a category, filter or correct a field | Existing generic hover and press effects compete with selection. | Fixed check space, 120ms border or check cue. No slide, shake, hover zoom or stagger. |
| Dialog and status | New components need entry and dismissal cues. | Enter for 160ms over 3–5px, exit a dialog in 100ms. Clear errors immediately. Browsers without discrete transitions close immediately. |
| Waiting | Existing pending line pulses continuously. | Use stable status text and reserved skeleton space. The gallery shows only one cycle of the old behaviour for comparison. |
| Activity completion | Existing celebrations occur in quiz, vote and RSVP components. | Reserve one 620ms burst for a confirmed first completion. Do not replay when returning to a screen, changing tabs, toggling a preference or reloading a receipt. Retain a plain confirmation. |

Use the gallery’s Motion panel to run both comparisons. The before examples reproduce the existing timing on sample content. The after examples change state immediately. The gallery’s short retry delay simulates a network response only. Keyboard actions should change instantly. Respect OS reduced motion and use 0ms, no translation and no confetti. Never wait for animation events to publish content or update focus. Keep animation local to the changed element. Use opacity or transforms for movement, with no blur, permanent layers or JS frame loops. Keep the Home poster artwork and audit its existing 420/550ms entrance independently before live changes.

This review adapted the frequency, accessibility and gap checks from [Design Motion Principles](https://github.com/kylezantos/design-motion-principles/blob/main/skills/design-motion-principles/workflows/audit.md). The [Hallmark review criteria](https://github.com/Nutlope/hallmark), [Astryx composable controls](https://github.com/meta/astryx) and [Unslop review approach](https://github.com/heydamir/unslop) informed the small-screen and hierarchy checks. Pointer-driven ornament and third-party component retrieval add little to a touch-first picker. No skill or animation dependency was installed.

### Integration after approval

**Next.js.** Run `node design/campus-print-v2/build.mjs <outside-output-directory>` from the checkout with the pinned development dependencies. This generates a single offline gallery with all artwork and fonts embedded. The working application does not import it. Keep `components.tsx`, `components.css`, `tokens.css` and `assets/` together, resolving the shared controls import if moved. Import the component CSS once, after the app’s global styles. Preserve its relative SVG URLs. Reuse CampusButton, CampusInput and CampusLabel. Where a server list needs a static card, split its pure artwork and card markup from the interactive boundary. Never import gallery fixtures, zoom control, demo delays or sample completion logic into a student route. Verify styling in the final production CSS order.

**Flutter.** Transfer the semantic pairs to a ThemeExtension. Map sizes to logical font sizes, height to TextStyle.height and tracking to size × em. Use variable weight axes where supported and tabular figures for numbers. Keep the platform text scaler, scroll padding and SafeArea. Package equivalent licensed DM Sans and Anton native font files if required by the target engine, preserving the OFL notices. Reuse these SVG masters. If a native renderer omits patterns, rasterize them offline into transparent density variants. Use a single radio group with labeled semantics and an excluded decorative image. Use wrapping layouts and natural heights at 320dp and 200% text. Keep the selected mark visible. Use live regions for status, managed focus on validation and safe default dialog actions. Map durations to Duration and the three curves to Cubic. When MediaQuery.disableAnimationsOf(context) is true, snap to the final state and omit the burst. Validate with TalkBack, VoiceOver, on-device text scaling and a constrained connection before shipping.

## Integrated V2 presentation adoption (candidate, not live)

Owner-approved V2 reference kit (same artwork, tokens and static/pure presentation surface). Actual Next app imports only the approved component CSS and local seven SVG assets once, after globals; gallery/sample fixtures, demo delays, zoom controls and assumed permissions never enter application routes. Typography and stronger field edges adopted on the signed learner surfaces, static status and warning cards preserve existing exact text and semantics. Ordinary navigation, hero arrival, hover zoom and endless pending pulse are removed; retained real activity confirmation triggers use the 620ms motion duration and respect OS reduced motion. Category art is displayed only when the existing published category projection is present. The persisted arts code maps to music solely for artwork. Read-only hosted rows without category facts keep the original event artwork. Explicit pending/empty/auth/authority and the exact source/fixture gates do not depend on visual treatment. Independent local qualification and staging approval remain mandatory before publishing.
