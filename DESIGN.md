# CampusHub · Campus Print V2
Web product guide · 30 December 2026 · design review candidate

Start here for a new page. The product code is the reference. The original Astra artwork, light paper, cobalt blocks, lemon accents and ink outlines make CampusHub recognisable at a glance. Let the university name and the real campus content do the localising. Use quiet reading layouts for private information and staff work.

## Build a page in five steps

1. Identify the audience, the action they came for and what the existing loader actually authorises. Keep tenant names, times, status, read-only boundaries, academic claims and safety language visible. Give unavailable data its own state. Never infer permission from a theme, URL, artwork, form field or sample.
2. Choose **one** template below. Use one main landmark and one H1. Import the header, the scoped session actions and the correct navigation. Keep page and database code on the server. Only the interactive child needs a client boundary.
3. Pick one primary action and use secondary links only where a destination exists. Prefer a native form with a real submit button. Keep existing names, native submission, history, server filters and cursor behaviour.
4. Compose from the registry. If a primitive falls short, add a typed variant there, a keyboard example in `design/print` and a regression test. Keep data loading and business decisions out of visual components.
5. Compare the **actual route** with its approved counterpart at each review size, in both themes. Record the role, fixture, SHA, width, scale, failure states and gaps. Send the real captures with the handoff.

### Example from the Opportunities composition

```tsx
import { StudentShell, PageMast } from "@/components/ui/campus-print-v2/layout";
import { LearnerSurfaceHeader } from "@/components/ui/learner-surface-header";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { CampusHomeNavigation } from "@/components/campus-home/campus-home-navigation";
import { Notice } from "@/components/ui/campus-print-v2/static";
import { OpportunityList } from "@/components/opportunities/opportunity-list";

// Fragment inside an authorised collection. Derive hosted and all flags in the caller.
return <StudentShell className="learner-opportunity-board">
  <LearnerSurfaceHeader campusLabel={campus.tenantDisplayName}>
    <StudentSessionActions />
  </LearnerSurfaceHeader>
  <CampusHomeNavigation tenantSlug={campus.tenantSlug} currentPage="opportunities"
    localReadOnlyProof={hosted} showLocalHostedOpportunities={hosted}
    showLocalSave={showLocalSave && !hosted}/>
  <PageMast kind="opportunities">Opportunities</PageMast>
  {hosted && <Notice tone="warning" note className="stage-mode-note">
    <p className="cp-caption">Fictional test opportunities. Applications and saving are disabled.</p>
  </Notice>}
  <OpportunityList {...authorisedListProps} />
</StudentShell>;
```

Use the full `OpportunityCollectionPage` in `src/components/opportunities/opportunity-surfaces.tsx` for the actual key, incomplete-result notice, detail links and pagination. The example demonstrates composition. Never assume a particular feature flag is true for another route.

## Template selection

| Need | Follow | Composition rule |
|---|---|---|
| Home | `campus-home/campus-home-page.tsx` | Brand and account tools, genuine scope notice, original photo cover, three authorised updates, dated highlights. Preserve jump links and DB order. |
| Updates / detail | `campus-home/publication-feed.tsx` and `publication-detail.tsx` | Keep scope next to the search field. A publication card uses the real priority property. Reader is one column, complete text, credit and campus time. |
| Events / agenda | `events/event-surfaces.tsx` and `event-month-planner.tsx` | Existing view links, database-wide authorised Upcoming/Past search before keyset paging, bounded loaded Week/Month/Responses search, agenda and one actionable poster per event. New search and clear reset the cursor; Previous/Next preserve the query, view and selected university. Entire blue poster is the link. Detail keeps one ticket, actual response capability, time, venue and calendar action. |
| Opportunities / saved | `opportunities/opportunity-surfaces.tsx` and `local-saved-list.tsx` | Lavender mast, plane, independent type and query forms. The label, image and colour come from the record type. Ordinary and hosted search both use bounded database reads; keep the ordinary private server action and existing hosted-only POST admission separate. Use shared OpportunityCard, Campus controls, native filter/keyword forms and pager. Never display a loaded-page filter as a board-wide search. |
| Profile / notifications | `src/app/(student)/profile/page.tsx`, `notifications/hosted-fictional-inbox.tsx` | Membership facts before appearance. Show actual XP only when supplied. Inbox uses a named filter nav, current check and count. No invented unread state or write action. |
| Quiz / polls / sports | `quiz/daily-quiz-presentation.tsx`, `polls/local-poll-form.tsx`, `sports/*-surfaces.tsx` | Clear question and one decision at a time. Preserve privacy, hidden totals, retry rules, time zone and correction history. |
| Entry / membership | `auth/*`, `src/app/(auth)/registration`, `src/app/(student)/membership-request` | Illustrated entry with a short form, compact test note, optional academic group. Confirmation, email verification, institutional review and actual membership are distinct states. |
| Privacy / student records | `src/app/(student)/privacy`, `transparency/transparency-page.tsx` | Readable measure, factual summary, plain language and genuine help links. Use quiet record layouts for private reports, corrections and renewals. |
| Admin / publisher / review | `ui/desk.tsx`, `governance/student-directory.tsx`, `publisher/publication-management-page.tsx` | Desk shell, university context, scoped filters, results, bounded review panel. Keep decision and evidence together. Preserve list semantics in the directory and confirmation gates. Mixed-role screens reuse record styling. |

Component paths above start in `src/components` unless marked otherwise. Existing legacy wrappers can keep their landmarks and import shared children. Do not nest a new shell inside an existing main.

## Component registry

Use named imports. `@/` resolves to `src/`. All ordinary field and button props reach their native element.

| Exact module | Exports and supported props |
|---|---|
| `@/components/ui/campus-print-v2/layout` | `StudentShell({width?,className?,children})` wide or reader. `PageMast({kind,id?,children})` opportunities, profile, inbox, sports or polls for short titles. `SectionTitle({id,children,action?})` for an H2 with one trailing action. |
| `@/components/ui/learner-surface-header` | `LearnerSurfaceHeader({campusLabel,children,ariaLabel?,wideActions?,publicationLabel?,ticketLabel?})` owns the brand and one theme switch. Pass existing authorised controls as children. |
| `@/components/ui/campus-print-v2/campus-identity` | `CampusIdentity({label})`: name and original, decorative demo crest in one row. Never a permission signal. |
| `@/components/ui/campus-print-v2/event-media` | `EventMediaView({value,mode})`: approved bundled media only, 16:9 cover or complete detail. Focal position top, center or bottom. |
| `@/components/ui/brand` and `@/components/ui/theme-switch` | `Brand()` includes `ThemeSwitch()`. Use it once. The switch has a native checked state and persists only the device preference. |
| `@/components/campus-home/campus-home-navigation` | `CampusHomeNavigation({tenantSlug,currentPage?,compact?,omitCampusHomeLink?,isCampusHomeLinkCurrent?,showLocalPlay?,showLocalSave?,localReadOnlyProof?,showLocalHostedOpportunities?})`. Current pages are home, events, opportunities, fixtures, results or me. This is both the desktop and bottom nav. Explicitly project allowed destinations. |
| `@/components/ui/desk` | `DeskShell({area,width?,children,...mainProps})` admin, review or publisher. Width reading or wide. `DeskTable({caption,headings,rows})` pairs two native headers with rows of `{label,value}`. Keep meaningful row headers at every width. |
| `@/components/ui/campus-controls` | `CampusButton` variants primary, outline, compactOutline, collectionSubmit, underline. Specify type. `CampusIconButton` requires a label and decorative child. `CampusLabel` supports stacked. `CampusInput`, `CampusSelect`, `CampusTextarea` use form or collection. `CampusCheck` takes label and kind checkbox or switch. |
| Same controls module | `CampusCard` renders section, article or li. Variants panel, review, list, receipt, preferences. `CampusStatus` renders p or span. Variants caption, badge, decision, event, unread, caution. `CampusPager` compact, collection or inbox. Give each nav an accessible name. |
| `@/components/ui/campus-print-v2/static` | `EventPosterTicket({art?,title,children,media?})`, `EventPosterTitle({title,id})`, `CategoryArt({id})`, `categoryArtKey(category)`, `Mark({name})`. Supply a single real title link and a metadata block. `EventCard({id,category?,top,bottom,day,time,place,heading?})` is the explicit two-line preview. |
| Same static module | `DemoNotice({children,className?})` for established demo/read-only restrictions only; native note and truthful copy, not a substitute for errors. `Notice({tone,title?,children?,announce?,note?,className?})` info, success, warning, error, offline or retry. `FieldError({id,children})`, `EmptyState({art,title,children})`, `EventSkeleton({label})`. |
| `@/components/ui/campus-print-v2/controls` | `CategoryPicker({name,value,onChange,required?,legend?,customName?,customId?,error?,customError?,disabled?})`. Selection is `{id:Category|null,custom:string}`. `CategoryFilters({value,onChange})` for authorised local sets only. `categoryValue(id)` returns the submission code. |
| Same interactive module | `ErrorSummary({errors})` takes an array of id/text pairs. `Toast({message,dismiss,tone?})` success or info. `Tabs({label,items})` labelled panels of `{label,panel}`. `Tooltip({label,text})` for optional help. `Drawer({open,title,onClose,children})` and `ConfirmDialog({open,title,description,cancel,action,onClose,onConfirm})` stay mounted. |
| `@/components/opportunities/opportunity-card` | `OpportunityCard({item,tenantTimezone,href,hosted})` renders an li. Keep cursor construction, query scope, result counts, retry and server responses in `OpportunityList`. |
| `@/components/campus-home/publication-card` | `PublicationCard({publication,tenantSlug,tenantTimezone,returnCursor?,browseUpdates?,publicationQuery?})` retains office, time, full accessible name and return link. |
| `@/components/notifications/hosted-fictional-inbox` | `HostedFictionalInboxView({centre,slug,view,continuation})` composes receipt rows and authorised links. |
| `@/components/quiz/play-progress` and `@/components/quiz/daily-quiz-presentation` | `PlayProgress({summary,readOnlyPreview?})` needs an actual OwnXpSummary. `DailyQuizPresentation({state,onStart,onSelect,onBack,onContinue,onDone,onReview?,onEditReview?})` receives decisions from the controller. |
| `@/components/polls/local-poll-form` and `@/components/events/proposal-category-picker` | `LocalPollForm({tenant,operation,poll?})` for existing create, edit, open, close or vote flows. `ProposalCategoryPicker({value,onChange,disabled?})` preserves the proposal editor’s field names. |
| `@/components/ui/icon`, `@/components/ui/celebration` and `@/components/ui/navigation-pending-hint` | `Icon({name})` for navigation and content glyphs, `Celebration()` for one confirmed outcome and `NavigationPendingHint()` inside an actual Next link. |

## Type and materials

`src/components/ui/campus-print-v2/tokens.css` is the web source. `tokens.json` supplies portable values. Root layout loads shared CSS once. The existing `globals.css` maps legacy colour roles to these semantics. Keep new compositions in the library. `product.css` owns learner composition, `controls.css` handles interactive widgets, `components.css` provides base states and poster geometry. `src/app/workspaces.css` holds staff templates. Keep role-specific rules scoped.

| Class | Local face | Mobile / desktop px at default text size | Weight | Line height | Tracking em |
|---|---|---|---|---|---|
| .cp-display | Anton | 46 / 76 | 400 | 1.04 | -0.014 |
| .cp-h1 | DM Sans | 32 / 44 | 850 | 1.12 | -0.05 |
| .cp-h2 | DM Sans | 24 / 30 | 800 | 1.18 | -0.04 |
| .cp-h3 | DM Sans | 20 / 23 | 760 | 1.24 | -0.03 |
| .cp-h4 | DM Sans | 17 / 19 | 735 | 1.3 | -0.02 |
| .cp-body | DM Sans | 16 / 17 | 450 | 1.52 | 0 |
| .cp-label | DM Sans | 15 / 16 | 720 | 1.32 | -0.012 |
| .cp-caption | DM Sans | 13 / 14 | 550 | 1.45 | 0.006 |
| .cp-numbers | DM Sans | 26 / 36 | 800 | 1.12 | -0.035 |
| .cp-button | DM Sans | 16 / 16 | 740 | 1.3 | -0.012 |
| .cp-navigation | DM Sans | 14 / 15 | 680 | 1.32 | -0.012 |

Use Anton on short mastheads or poster titles. The ticket adapts to available space and switches long titles or overlong words to DM Sans, rather than breaking an otherwise readable word beside the illustration. Use sentence case elsewhere. Keep numeric labels tabular. Retain local OFL files with the 35,512-byte DM Sans variable and 19,640-byte Anton WOFF2. Preserve the existing hashed filenames under `public/campus-static` and the mobile-specific versions of the campus illustration and student cutout. Never fetch a font at runtime from an external provider.

| --cp- role | Light | Dark |
|---|---|---|
| canvas | #f8f8f5 | #10131f |
| paper | #ffffff | #1b2031 |
| ink | #15172b | #f6f7ff |
| body | #38425d | #d0d6ea |
| muted | #57617b | #acb6d2 |
| line | #dfe3ee | #343c56 |
| field | #747e96 | #8996b7 |
| accent | #3044ce | #abbaff |
| tint | #e8edff | #2a3462 |
| success | #096044 | #86efc8 |
| successSurface | #d9f5e9 | #143e36 |
| warning | #764300 | #ffda86 |
| warningSurface | #fff0c6 | #403320 |
| error | #9b223d | #ffc0cc |
| errorSurface | #ffe5ec | #502238 |
| primary | #3449d7 | #3449d7 |
| onPrimary | #ffffff | #ffffff |
| blue | #3045da | #3045da |
| lemon | #f6fa56 | #f6fa56 |

Set `data-theme="dark"` on the root only for explicit dark preference. Use *onPrimary* on primary and blue. Lemon uses fixed print ink. The plane sits on lilac, with plum lettering. Pair success, warning and error foregrounds with their matching surfaces. Do not invent red, green or gold decisions from cosmetic choices.

### Measurements and responsive rules

- Space steps 1, 2, 3, 4, 5, 6, 8 and 10 give 4, 8, 12, 16, 20, 24, 32 and 40 px at the default root size. Control radius is 13, card radius 20. Use a 1px divider, 2px selection edge, 3px visible outline. Reserve `--cp-shadow-lift` for priority or interactive lift. Keep visually quiet items flat.
- Use 16px phone gutters where possible. The body is the named `app` inline-size container. At less than 19rem, put navigation inline, reflow fields and let names wrap. The reader measure is 48rem. From 50rem use normal desktop navigation, a centred layout up to 71rem, paired listing columns and a genuine secondary rail on Home. Event lists add a third column at 68rem.
- Layer order is base 0, nav 20, toast 40, skip 50. Native modal dialogs occupy the browser top layer. Keep safe-area padding, avoid fixed heights and preserve focus scroll clearance. Prefer 48px targets with a 44px minimum for compact actions. Keep heading text, status and accessible action names available when art is hidden.

### Artwork

`src/components/ui/campus-print-v2/assets/event-*.svg` holds seven original transparent illustrations. Approved file keys are **pageants, music, culture, clubs, careers, sports, other**. The submission code `arts` maps to artwork key `music`. Only a selected Other exposes the required custom text box. Do not propagate an old custom value after a different choice. The absence of category information uses the generic ticket illustration. Never infer a category from a title.

A card with approved media keeps its 16:9 crop and real event title link; the focal position is a typed top/center/bottom option (center default). The detail shows the original full poster with preserved proportions, complete text and alt description; never use an image as the sole event information. Keep the illustrated category/ticket art when media is absent. The Kivara/Maruvo sample is local only: six original generated documentary-style images and portrait event posters, each with a small content-addressed WebP cover and a complete optimized WebP detail. The local read-only rehearsal may bind these exact illustrative samples after the signed scope is resolved. The gallery exposes focal variants. Valid media takes precedence; never layer category illustration art on a photo or poster. The shared client fallback renders the original category poster only when the bundled cover is missing or cannot load. No external uploads or storage; the detail remains readable if a media request fails. New runtime media must come from a separately approved authorized record projection, not URL parameters, title heuristics or an external URL. Keep demo restrictions compact and informational; retain all genuine warnings, errors and actual availability language.

Use the original hashed artwork under `public/campus-static`. Reserve image geometry. Avoid a second download for unused variants. The seven SVGs total 19,479 bytes. Use the dedicated opportunity, browse, ticket, sport, play and event stickers at their intended sizes. Do not recolour the original work for dark mode.

## States and interaction

| Situation | Behaviour |
|---|---|
| Idle / hover / press / selected | Maintain a clear label and stable hit area. Use hover on capable devices. Buttons move by at most 1px on press. Keep native radio, checkbox, current or selected state and a non-colour cue. |
| Invalid entry | Preserve the value. Set aria-invalid and aria-describedby. Give FieldError an id. On a blocked submission mount ErrorSummary with a new attempt key. Focus the summary once, then link to the fields. Never refocus on each keystroke. |
| Pending / slow connection | Set aria-busy on the region and keep a short status. Disable duplicate submission. Use the existing link pending hint and stable skeleton space only where useful. Never invent an ETA. |
| Empty / filtered out | Say which set was searched, distinguish zero results from incomplete data and offer a real reset. Keep the loaded-page and server-wide distinction. |
| Unavailable / offline / retry | Give a safe next step when one exists. Avoid raw exceptions. Do not announce that a write failed if the outcome is unknown. Do not replay an ambiguous write. Keep a read-only explanation beside the affected region. |
| Warning / confirmation | Use a persistent note for restrictions, status for non-urgent updates and alert for urgent new errors. Keep destructive actions explicit and focus the safe action first. Escape closes an overlay and returns focus. |
| Success / toast | Refer only to the confirmed result. Keep consequential information inline. A dismissible status message supplements it. Use no timed disappearance for essential information. |

```tsx
import { CampusButton, CampusInput, CampusLabel } from "@/components/ui/campus-controls";
import { FieldError } from "@/components/ui/campus-print-v2/static";

<CampusLabel htmlFor="venue" stacked>Venue</CampusLabel>
<CampusInput id="venue" name="venue" required aria-invalid={!!issue}
  aria-describedby={issue ? "venue-error" : undefined} />
{issue && <FieldError id="venue-error">{issue}</FieldError>}
<CampusButton type="submit" disabled={pending} aria-busy={pending}>
  {pending ? "Saving…" : "Save changes"}
</CampusButton>
```

### Motion

Apply the frequency and interruption audit from [design-motion-principles](https://github.com/kylezantos/design-motion-principles). The reference was reviewed read-only. Match cadence to the interaction. Animate the feedback and never make students wait for the page.

| Token | Time | Use |
|---|---:|---|
| instant | 0ms | Focus, availability and content |
| press | 80ms | Small button depression |
| change | 120ms | Selected navigation, tabs, card edge and category check |
| enter | 160ms | Status, dialog, drawer and progress response |
| exit | 100ms | Overlay dismissal where discrete transitions are supported |
| celebrate | 620ms | One confirmed new activity only |

Standard curve (0.2,0,0,1), entry (0.16,1,0.3,1), exit (0.4,0,1,1). Keep page changes immediate, with active-link feedback and a small pending cue. No whole-page arrival effect, looping pulse, blur, hover zoom, bouncing or stagger. The browser may dismiss a dialog instantly. Keep focus independent from animation. Under reduced motion use final states with zero transition, no movement and no particle burst. Never celebrate a preview, rejection, retry, previous result or uncertain response. Check actual receipts in the RSVP, poll and quiz components. The Motion example in the offline explorer intentionally reconstructs the old timing on one side.

### Flutter mapping

Map tokens to a ThemeExtension, use ColorScheme semantic foreground/surface pairs and TextTheme styles from the portable table. Letter spacing in logical pixels is the current font size multiplied by the tracking value. Retain TextScaler, SafeArea and LayoutBuilder. Map native radio groups, focus traversal, selected semantics and announcements before adding transitions. Use the same millisecond constants with Cubic curves. Respect MediaQuery.disableAnimationsOf(context). Keep gallery fixtures and preview timing outside the app.

## Visual decisions

| Use | Avoid |
|---|---|
| `<PageMast kind="opportunities">Opportunities</PageMast>` and an OpportunityCard with its real type, provider, deadline and destination | An arbitrary white panel around a heading, marketing paragraph, another nested card and repeated “View” buttons |
| `<CampusButton variant="outline" type="button">` for a secondary action | A private Button copy, an inline colour or a new utility string on every page |
| `className="cp-h2"` and a semantic heading, `var(--cp-accent)` for the action | A hard-coded font, brand hex, gradient, tinted disabled text as the sole explanation, or an icon-only link without an accessible name |
| Real attendee status, named links, desk review rows, clear membership boundary | Sample counts, synthetic achievements, guessed categories or exposing a feature because it looks good in a preview |

### Acceptance before handoff

1. Run `node design/print/build.mjs <absolute-output-folder>` from the checkout with locked dependencies installed. Open `Showcase.html` and `Showcase.html#motion`. The builder bundles local samples, the actual shared UI, both typefaces and licences offline. The showcase alone substitutes a local anchor for Next navigation. It is outside the application route tree.
2. For ordinary bounded changes run the Campus Print contract and affected component/route regressions, scoped lint, and visual checks. For integrated releases and existing mandatory release gates run the full Vitest suite, TypeScript no-emit, ESLint and production build. `src/components/ui/campus-print-v2/print-contract.test.ts` checks token parity, common page-level escapes, duplicate control names and gradients or endless CSS animations. These checks cannot judge whether a composition looks right.
3. Verify the candidate against an exact clean source archive and approved **local synthetic** fixture, with both campus boundaries intact. Rerun affected roles and states. Capture matching 320, 390 and 1440 CSS px in both themes. Include 200% text, real long labels, keyboard, touch, reduced motion and empty/error paths.
4. Inspect screen edges, focus and reading order, poster padding hit targets, contrast, real first visible content, filter scope, sign-out, identity switching, detail return path and pagination. Compare both themes visually. Test on a constrained network. Record measured data separately from estimates.
5. Report actual SHA, pass/fail evidence, any earlier compatible evidence, route exceptions and unverified states. A gallery preview or engineering pass alone cannot qualify a real route. Preserve the independent approval gate before any release.

### Governed fictional stage V4 event media
The exact V4 stage can render the six already approved original cover/detail WebPs only from its separately admitted signed scope, deterministic event ID, tenant ID and current exact event version. No title-based mapping, external image URL, storage grant or ordinary live record inference. The approved category illustration remains the Event ticket fallback when the exact media binding is absent or the image fails; the previous V4-compatible rollback app deliberately uses the illustration-only prior rendering. Both preserve the shared Campus Print poster geometry, focal crop, compact read-only notice, native controls and university scope. The separate reviewed remote identity and exact release pin must be completed before hosted publication; an ordinary user or local flag cannot enable V4.
