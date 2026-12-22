# Nut AI

An open-source AI photo calorie tracker that never shows a number it cannot justify.

Point your camera at a meal and get calories and macros — with an honest uncertainty range, the
assumptions it made shown as editable chips, and a correction flow that recomputes everything locally
and instantly. No subscription and no paywall. The app asks you to sign in with a free publik
account once, the first time you open it.

<img src="docs/img/hero.png" alt="Nut AI home screen" width="320" />

> **Status: alpha.** The full loop works on iPhone and Android — scan, review, correct, log, track.
> On-device inference and the published accuracy numbers are still ahead. Expect sharp edges.

## What works today

- **Photo scans** with your own AI key: the model identifies components (a burger comes back as
  patty, bun, and toppings — never one blob), the deterministic engine does every number, and each
  row shows its uncertainty band and where its data came from.
- **Four camera modes** — food photo, **barcode** (bundled-database hits cost nothing and never
  touch a model), **nutrition label** (transcribes the printed panel, refuses to guess a missing
  serving weight), and **receipt** (reads the line items, then fetches each item's published
  nutrition with the merchant as the brand).
- **No camera needed**: **Describe a meal** (write what you ate, get an AI estimate) and **Choose a
  photo** (a meal photo from your photo library) sit next to the camera, for a phone whose camera
  cannot be used. Both go through the same review screen as a camera photo.
- **Food Database search** on the bundled USDA database: on the phone, no network, no key. Plain
  foods come first ("rice" finds plain rice, a name shows once). Pick the amount before you log it:
  the food's servings with a realistic default (a medium banana, a large egg), a number of servings
  or grams, and the live kcal and macros. Home lists each entry of the day with its amount and
  kcal; tap one to change the grams or delete it.
- **Web lookup for branded and restaurant food**: when the local database misses — or a logo in
  frame names a brand — one search against the provider's own tool transcribes the published
  nutrition facts, source URL attached. Menu ambiguity comes back as options that each carry their
  own macros, so answering "which sandwich?" is instant and free.
- **Fix Result**: describe what's wrong in a sentence; only what you mention changes.
- **Exercise logging** where Run and Weight lifting use MET × your body weight × minutes (no model),
  Describe is the one AI-estimated path and says so, and Manual is your number verbatim. Home lists
  the workouts of the day; they do not change your calorie target.
- **Adaptive targets** that re-derive from your weigh-in trend, with hand-set targets always
  respected.
- **Export / import**: one JSON file with everything; restore it from the first onboarding screen on
  a new phone. Your API key never travels in it.

---

## Why this exists

Photo calorie trackers converged on a bad pattern: show one confident number, hide the uncertainty, and
paywall the correction. The number is a guess — portion estimation alone carries 26–37%+ MAPE across
every published model — and presenting a guess as a fact is the actual product failure.

Nut AI is built around one rule:

> **The inference model never owns a number the user sees.**

The model is a perception device. It answers *what foods are here, what form are they in, how big
relative to what else is in frame, what reference objects are visible, what could I not see.* Then:

- **Grams** come from a deterministic reconciliation ladder — packaged label, discrete count, your
  personal prior, reference-object geometry, standard portion, and only last the model's own estimate.
  When the top two sources disagree by more than 35%, that becomes a *question*, not a blend.
- **Nutrition** comes from a real database row, snapshotted at log time and immutable thereafter.
- **Totals** are arithmetic.
- **Confidence** comes from measured per-category error against a kitchen-scale-weighed golden set —
  not from asking the model how sure it is.

Every consequence of that rule is a feature: corrections are free and offline, historical logs never
silently change, and the two worst bugs in this product category become structurally impossible.

## Two ways to run it

Chosen during onboarding, changeable any time, and presented neutrally:

- **Bring your own key** — your own Anthropic / OpenAI / Google key. Your photo goes to the provider you
  named and nowhere else.
- **On-device** — free, private, works on a plane. Accuracy is **unproven** and will be measured and
  published before it ships as a default.

Either way, barcode scans of foods in the bundled database, food search, changing the amounts on a
result and manual exercise entries work offline with no key at all. Photo, label and receipt scans
and Describe a meal need an AI provider.

## What we deliberately leave out

No paywalled shutter button. No social feed. No streak-restore purchase. No opaque "AI health score".
No red numbers for missed goals — red is reserved for safety warnings, never for food or bodies.

## Repository layout

```
apps/mobile/      the Expo app — the ONLY package with React Native imports
packages/         pure TypeScript, importable under plain Node:
  core-schema     Zod source of truth for every payload shape
  gram-engine     the reconciliation ladder, densities, yields, oil absorption
  resolver        food name → database row (FTS5 candidates + six-signal scoring)
  totals          recompute, macro reconciliation, rounding
  confidence      measured bands, structural widening, per-meal quadrature
  repair          the question bank and expected-value gating
  goals           BMR/TDEE/macros, EWMA trend, adaptive TDEE
  prompt          system prompt, few-shots, prompt versioning
  db-adapter      one interface, two impls: expo-sqlite | node:sqlite
  clamp           the deterministic sanity clamp
eval/             accuracy harness — imports the real engine, runs under Node
```

**`packages/*` must stay React-Native-free.** This is enforced by `npm run check:node-purity`, which
both scans for forbidden imports and actually imports every package under bare Node. It is not a style
rule: the accuracy harness has to run the *real* gram engine and resolver against the golden set. If
those become RN-only, the harness can only score raw model output — which measures the wrong thing,
because most of the accuracy lives between the model and the number.

## Put it on your phone

You can build it yourself. One-time setup, ~20 minutes. The first time it opens, the app asks you
to sign in with publik; a release build needs the publik app token (see `docs/PUBLIK-API.md`).

**iPhone** (needs a Mac with [Xcode](https://apps.apple.com/app/xcode/id497799835)):

```bash
git clone https://github.com/Blueturboguy07/nut-ai.git
cd nut-ai && npm install
npm run data:build                      # builds the bundled USDA nutrition database
cd apps/mobile && npm run prebuild      # generates the native project
open ios/NutAI.xcworkspace              # then: pick your phone, press Run (⌘R)
```

Xcode will ask you to pick a signing team the first time: your free Apple ID works (apps signed
this way re-install every 7 days; a $99/yr developer account removes that limit). Because
`com.nutai.app` is registered to another Apple team, set a unique bundle identifier for your own
team when prebuilding (for example `IOS_BUNDLE_ID=com.yourname.nutai npm run prebuild`).

Apple does not grant a free Apple ID the HealthKit capability, so the build above has no HealthKit:
no Health entitlement, the HealthKit library is not linked, and the app shows no Apple Health
screen, row or onboarding step. The app runs the same otherwise. If you have a paid Apple Developer
Program membership, get HealthKit back with `SKIP_HEALTHKIT=0` for the prebuild and for the Xcode
build (app.config.ts is read again at build time).

**Android** (any computer with [Android Studio](https://developer.android.com/studio)'s SDK):

```bash
git clone https://github.com/Blueturboguy07/nut-ai.git
cd nut-ai && npm install
npm run data:build
cd apps/mobile && npx expo run:android --variant release   # phone plugged in, USB debugging on
```

Photo scans run on **publik API** by default — no key to paste. AI use counts toward your publik
plan, and the app shows it as a percent of the plan limit, never as money. Linking the phone to
your publik account gives some free use to try it, once; then a plan, a pack or your own key
takes it from there. Scans can also run on your own Anthropic, OpenAI or Google key, added during onboarding or
later in Profile. Without any of it, barcode scans and food search still work; photo scans, label
scans and Describe a meal need an AI provider. Builders: see `docs/PUBLIK-API.md` for the one value a build needs
before publik mode shows up.

## Your data stays yours

- Everything lives in a local SQLite database on the phone. **App updates never touch it**, on
  either platform. The only thing that deletes it is you: "Start over" in Profile, or uninstalling
  the app.
- **Export data** in Profile writes one JSON file with every meal, weight, workout, goal and
  setting. **Restore from a backup** on the first onboarding screen (or Import in Profile) brings
  it all back — that is the move-to-a-new-phone path.
- Your API key is the one thing a backup never contains: keys live in the OS Keychain/Keystore,
  out-of-band from your data, and are never written to any file. Re-enter the key once after a
  restore. The same goes for the publik API key this phone minted: a restored backup remembers
  that you chose publik, and Profile → AI provider → Connect mints a fresh one for the new phone.

## Development

Requires Node 22.16 or newer, or Node 24 or newer (not Node 23): the corpus build and the test
harness use the built-in `node:sqlite` with FTS5, so there is no native module to compile and no
C++ toolchain to install on Windows. Node 22.13-22.15 and 23.x have node:sqlite without FTS5 (or
none at all); `npm install` stops on them and says so.

```bash
npm install
npm run check        # lint + typecheck + tests + node-purity
```

**Expo Go is not a supported development mode.** The camera, SQLite, Keychain key storage, HealthKit,
and file export/import all require a compiled app — build with Xcode or `expo run:android` as shown
above.

## Licensing

Application code is **AGPL-3.0-or-later**, with a GNU AGPL §7 additional permission allowing
distribution through app stores — see [`LICENSE`](LICENSE). Without that grant, App Store distribution
would conflict with the AGPL.

The bundled nutrition database is a **separate work under separate terms** (CC0, ODbL, CC BY 4.0, OGL
v3.0 depending on the source) — see `THIRD-PARTY-DATA.md`. Data licenses and code licenses are legally
independent; neither discharges the other.

## Medical disclaimer

Nut AI's estimates are AI-generated approximations and may not be accurate. Nut AI is not a medical
device and does not diagnose, treat, cure, or prevent any medical condition. It is not a substitute for
professional nutritional or medical guidance — consult a registered dietitian or healthcare provider for
personalized advice.
