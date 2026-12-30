# ReelPilot Agent

A Jarvis like creator helper assistant built by Aryanmouli Cherupalli.
You speak in plain words. ReelPilot plans the step, uses its tools,
verifies the result against what it stored, and reports back plainly.

ReelPilot helps creators run the boring half of posting: ideas,
pipeline, schedule, analytics, and brand deals. It never posts,
publishes, sends, contacts a brand, or buys anything. It drafts and
tracks, and you review and publish.

## What it does

- Content ideas bank with an optional pillar per idea. Duplicates are
  refused. Every idea moves through a pipeline, idea to scripted to
  filmed to edited to posted, one honest step at a time. Skips,
  backward jumps, unknown ideas, and unknown stage words get a plain
  error and change nothing.
- Hook generator: six distinct hook lines for a topic, tailored with
  your remembered niche and audience when you set them.
- Script outlines: hook, three beats, and a call to action, using
  your remembered niche and the idea pillar when there is one.
- Captions with hashtags derived from the topic words and your
  niche, capped at your remembered maximum hashtags preference.
- Posting schedule: schedule an idea or topic for a date and
  platform, list what is coming soonest first, and get a warning
  when two posts clash on the same day and platform.
- Analytics log: record views, likes, and comments for a posted
  title. Engagement rate is computed from your numbers only, zero
  views refuses to divide instead of inventing a rate, best post is
  ranked by engagement, and the weekly report totals only what you
  actually logged, with an honest no data message when empty.
- Repurpose plans: one topic turned into a short video, a carousel,
  a long post, and a story, each with a concrete angle.
- Sponsorship tracker: brand deals with amount and due date, mark
  delivered and paid, and a running total of what is still pending.
  It never contacts anyone.
- Preference memory for niche, audience, platform, maximum hashtags,
  and posting days. View it any time, forget one item, or clear it
  all through the approval inbox.
- Approval inbox for destructive actions (delete all ideas, clear
  analytics, clear memory) with a risk label, a plain consequence
  line, approve, edit, reject, and snooze actions, and 48 hour
  expiry. Nothing is deleted before your yes, and the result is
  verified against stored state before it is reported done.
- Plain language reminders, follow up tracking that stays open until
  you resolve it, and a daily creator briefing: posts scheduled
  today and next, pipeline counts, pending deals, reminders due,
  open follow ups, and approvals waiting.
- Voice input and output where the platform allows, with typed
  fallback everywhere, stated plainly when voice is unavailable.

## How it works

Every command runs the same agent loop: understand the request, plan
the step, use the matching local tool, verify against stored state,
then report. The desktop engine is Python standard library only. The
mobile and web app mirrors the same engine in JavaScript, so both
sides answer the same way.

Gemini governs general questions when a key is present. The key lives
only in the GEMINI_API_KEY environment variable on desktop, or pasted
into the app on mobile and web. It is never in the code. With no
working key, ReelPilot says plainly that it is in offline demo mode
and every local creator tool still works.

## Example session

Real output from a local run on 2026-12-30 (full 34 command session
in examples/trial-session.txt):

```text
you> add idea morning routine pillar habits
[offline demo mode] plan: Add idea morning routine
Saved idea #1: morning routine under pillar habits [idea]. Next step: move idea 1 to scripted.

you> move idea 1 to filmed
[offline demo mode] plan: Move an idea in the pipeline
That jump does not work: idea #1 (morning routine) is idea, so the next step is scripted, not filmed. Nothing changed.

you> caption for morning routine
[offline demo mode] plan: Build a caption and hashtags for morning routine
Caption draft for morning routine:
Morning routine. The simple version, step by step, with the mistakes left in so you can skip them.
Made for busy parents. Save this for your next session and tell me which step you tried.
Planned platform: instagram.
Hashtags: #morning #routine #home #fitness #creator
Draft only. Nothing was posted.

you> log analytics for morning routine views 12000 likes 900 comments 60
[offline demo mode] plan: Log analytics for morning routine
Logged #1 morning routine: 12000 views, 900 likes, 60 comments. Engagement rate 8.00%.

you> briefing
[offline demo mode] plan: Daily creator briefing
Creator briefing for 2026-12-30:
Next scheduled posts:
- 2027-01-02 instagram: morning routine
- 2027-01-02 instagram: desk stretches
Pipeline: idea 1, scripted 1, filmed 0, edited 0, posted 0.
Pending deals: 1 ($500 not yet paid).
Open follow ups: 1
Nothing is posted for you. You review and publish.
```

## Run it

### Windows desktop exe

Download ReelPilot.exe from the GitHub Releases page (exe-v1.0.0) and
double click it. No install needed. The exe is unsigned, so Windows
SmartScreen may ask you to confirm the first time: choose More info,
then Run anyway. The exe is built by GitHub Actions with PyInstaller
from desktop/app.py, and the workflow verifies the file exists before
publishing it as a release asset.

For live Gemini answers on desktop, set your free Gemini key as an
environment variable before launching:

```powershell
$env:GEMINI_API_KEY="your-free-gemini-key"
.\ReelPilot.exe
```

### Android APK

Download ReelPilot.apk from the GitHub Releases page (apk-v1.0.0) and
install it. The APK is built by GitHub Actions with Expo prebuild.
This build is signed with a debug key, so Android may ask you to
allow installing from your browser or files the first time. Paste
your free Gemini key in the app for live Gemini answers; without it
the app runs in clearly labelled offline demo mode.

### From source

Desktop command line (Python 3.10 or newer, standard library only):

```bash
python desktop/cli.py "add idea morning routine pillar habits"
python desktop/cli.py "briefing"
python desktop/cli.py
```

Desktop window (Tkinter, standard library only):

```bash
python desktop/app.py
```

Mobile and web (Expo):

```bash
npm install
npm run web
npm run android
```

## Tests

```bash
python -m pytest tests/test_agent.py -q
npm test
npm run typecheck
npm run lint
npm run export:web
```

37 Python tests and 14 JavaScript tests cover the ideas bank and
pipeline rules, hooks, script outlines, captions and hashtag caps,
schedule clashes, analytics math including the zero views refusal,
repurpose plans, deals, memory, approvals with expiry, reminders,
follow ups, briefing, and the offline demo and fake key fallbacks.

## Tech

Python standard library for the desktop agent and Tkinter window.
Expo and React Native for mobile and web, with the same engine in
JavaScript. GitHub Actions builds the Windows exe with PyInstaller
and the Android APK with Expo prebuild. Gemini is optional and key
driven, with a clearly labelled offline demo mode without a key.

## License

MIT License. Copyright (c) 2026 Aryanmouli Cherupalli.
