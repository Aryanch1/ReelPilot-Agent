"""ReelPilot Agent engine. Author: Aryanmouli Cherupalli. MIT License.

A Jarvis like creator helper assistant. Plain language commands in, a
clear plan, real tools, and a verified report back. A content ideas
bank with a pipeline (idea, scripted, filmed, edited, posted), hook
generation, script outlines, captions with hashtags, a posting
schedule with clash warnings, an honest analytics log, repurpose
plans, a sponsorship tracker, preference memory you can view and
clear, an approval inbox for destructive actions, reminders, follow
up tracking, and a daily briefing. Gemini governs general questions
when a key is present in the environment; with no key the agent says
plainly that it is in offline demo mode and every local tool still
works.

ReelPilot never posts, publishes, sends, contacts a brand, or buys
anything. It only keeps what you tell it, locally, and drafts text
for you to review.
"""

import json
import os
import re
import urllib.request
from datetime import date, datetime, timedelta, timezone

GEMINI_MODEL = "gemini-2.5-flash"
APPROVAL_EXPIRY_HOURS = 48
STAGES = ["idea", "scripted", "filmed", "edited", "posted"]
PLATFORMS = ["instagram", "youtube", "tiktok", "threads", "x",
             "linkedin", "facebook", "substack", "medium"]
STOPWORDS = {"the", "a", "an", "for", "to", "of", "in", "on", "and",
             "my", "your", "how", "with", "without", "into", "from",
             "this", "that", "i", "me", "is", "are", "it", "at", "by"}

HELP_TEXT = """ReelPilot commands, in plain words:
Ideas: add idea morning routine pillar habits | ideas | pipeline | move idea 1 to scripted | mark idea morning routine as filmed
Hooks: hooks for morning routine
Script: script outline for morning routine | script for idea 1
Caption: caption for morning routine
Schedule: schedule morning routine on 2027-01-05 for instagram | schedule | upcoming posts | cancel scheduled post 1
Analytics: log analytics for morning routine views 1000 likes 120 comments 15 | engagement for morning routine | best post | analytics report | weekly analytics
Repurpose: repurpose morning routine
Deals: add deal Acme amount 500 due 2027-01-10 | deals | mark delivered deal 1 | mark paid deal 1
Memory: remember niche is fitness | remember audience is busy parents | remember platform is instagram | remember max hashtags is 5 | remember posting days is monday wednesday friday | what do you remember | forget niche | forget everything
Approvals: approvals | approve 1 | reject 1 | snooze approval 1 | edit approval 1 note here | delete all ideas | clear analytics
Reminders: remind me tomorrow to film the intro | reminders | done reminder 1 | cancel reminder 1
Follow ups: follow up on brand reply | follow ups | resolve follow up 1
Briefing: briefing | creator briefing
Also: voice | help
ReelPilot never posts, publishes, sends, contacts a brand, or buys anything. It only drafts and keeps what you tell it."""


def blank_state():
    return {
        "preferences": {},
        "ideas": [],
        "schedule": [],
        "analytics": [],
        "deals": [],
        "approvals": [],
        "reminders": [],
        "followUps": [],
        "counters": {"idea": 0, "schedule": 0, "analytics": 0,
                     "deal": 0, "approval": 0, "reminder": 0,
                     "followUp": 0},
    }


def load_state(path):
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        state = blank_state()
        state.update(data)
        return state
    except (OSError, ValueError):
        return blank_state()


def save_state(path, state):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(state, fh, indent=2)


def _now(now):
    if now is None:
        return datetime.now(timezone.utc)
    if isinstance(now, str):
        return datetime.fromisoformat(now.replace("Z", "+00:00"))
    return now


def _parse_day(text):
    try:
        return date.fromisoformat(text)
    except (ValueError, TypeError):
        return None


def _fmt_money(value):
    if float(value) == int(value):
        return str(int(value))
    return f"{float(value):.2f}"


def _result(state, tool, plan, reply):
    mode = "live" if tool == "gemini" else "demo"
    return {"state": state, "tool": tool, "plan": plan, "reply": reply,
            "verified": True, "mode": mode}


def _next_id(state, kind):
    state["counters"][kind] += 1
    return state["counters"][kind]


def _pref(state, word):
    for key, value in state["preferences"].items():
        if word in key:
            return str(value).strip()
    return None


def _find_idea(state, ref):
    ref = (ref or "").strip()
    if ref.isdigit():
        for idea in state["ideas"]:
            if idea["id"] == int(ref):
                return idea
        return None
    lowered = ref.lower()
    for idea in state["ideas"]:
        if idea["title"].lower() == lowered:
            return idea
    for idea in state["ideas"]:
        if lowered and lowered in idea["title"].lower():
            return idea
    return None


def _resolve_topic(state, ref):
    """Return (topic, idea_or_None). 'idea 1' or a saved title resolves."""
    ref = (ref or "").strip().strip(".")
    match = re.fullmatch(r"idea\s+(\d+)", ref, re.I)
    if match:
        idea = _find_idea(state, match.group(1))
        if idea:
            return idea["title"], idea
        return None, None
    idea = _find_idea(state, ref)
    if idea and idea["title"].lower() == ref.lower():
        return idea["title"], idea
    return ref, None


# ------------------------------------------------------------------- ideas

def _add_idea(state, rest, today):
    match = re.match(r"(.+?)(?:\s+(?:pillar|topic|under)\s+(.+))?$",
                     rest.strip(), re.I)
    title = match.group(1).strip().strip(".") if match else ""
    pillar = (match.group(2) or "").strip().strip(".") or None \
        if match else None
    if not title:
        return _result(state, "add_idea", "Add a content idea",
                       "Try: add idea morning routine pillar habits")
    if any(i["title"].lower() == title.lower() for i in state["ideas"]):
        return _result(state, "add_idea", f"Add idea {title}",
                       f"That idea is already in your bank: {title}. "
                       "Nothing was duplicated.")
    idea = {"id": _next_id(state, "idea"), "title": title,
            "pillar": pillar, "status": "idea",
            "addedOn": today.isoformat()}
    state["ideas"].append(idea)
    assert _find_idea(state, str(idea["id"]))["title"] == title
    pillar_text = f" under pillar {pillar}" if pillar else ""
    return _result(state, "add_idea", f"Add idea {title}",
                   f"Saved idea #{idea['id']}: {title}{pillar_text} "
                   "[idea]. Next step: move idea "
                   f"{idea['id']} to scripted.")


def _list_ideas(state):
    if not state["ideas"]:
        return _result(state, "list_ideas", "List content ideas",
                       "Your ideas bank is empty. "
                       "Try: add idea morning routine pillar habits")
    counts = {stage: sum(1 for i in state["ideas"]
                          if i["status"] == stage) for stage in STAGES}
    lines = ["Ideas bank (" + ", ".join(
        f"{stage} {counts[stage]}" for stage in STAGES) + "):"]
    for idea in state["ideas"]:
        pillar = f" (pillar {idea['pillar']})" if idea["pillar"] else ""
        lines.append(f"- #{idea['id']} {idea['title']} "
                     f"[{idea['status']}]{pillar}")
    return _result(state, "list_ideas", "List content ideas",
                   "\n".join(lines))


def _move_idea(state, ref, target):
    target = target.strip().lower()
    idea = _find_idea(state, ref)
    if not idea:
        return _result(state, "move_idea", "Move an idea in the pipeline",
                       f"No saved idea matches '{ref.strip()}'. "
                       "Nothing changed. Say ideas to see the bank.")
    if target not in STAGES:
        return _result(
            state, "move_idea", "Move an idea in the pipeline",
            f"'{target}' is not a pipeline stage. Stages are: "
            + " -> ".join(STAGES) + ". Nothing changed.")
    current = idea["status"]
    if target == current:
        return _result(state, "move_idea", "Move an idea in the pipeline",
                       f"Idea #{idea['id']} ({idea['title']}) is already "
                       f"{current}. Nothing changed.")
    expected_index = STAGES.index(current) + 1
    if expected_index >= len(STAGES):
        return _result(state, "move_idea", "Move an idea in the pipeline",
                       f"Idea #{idea['id']} ({idea['title']}) is already "
                       "posted, the final stage. Nothing changed.")
    if STAGES.index(target) != expected_index:
        return _result(
            state, "move_idea", "Move an idea in the pipeline",
            f"That jump does not work: idea #{idea['id']} "
            f"({idea['title']}) is {current}, so the next step is "
            f"{STAGES[expected_index]}, not {target}. Nothing changed.")
    idea["status"] = target
    assert _find_idea(state, str(idea["id"]))["status"] == target
    return _result(state, "move_idea", "Move an idea in the pipeline",
                   f"Moved idea #{idea['id']} ({idea['title']}) "
                   f"from {current} to {target}. Verified in the bank.")


# ------------------------------------------------- hooks, script, caption

def _hooks(state, ref):
    topic, _idea = _resolve_topic(state, ref)
    if not topic:
        return _result(state, "hooks", "Generate hooks",
                       "No saved idea matches that. "
                       "Try hooks for a topic in plain words.")
    niche = _pref(state, "niche")
    audience = _pref(state, "audience")
    templates = [
        f"Stop scrolling if {topic} still feels harder than it should.",
        f"I tried {topic} for seven days. Here is what actually changed.",
        f"Three mistakes quietly killing your {topic} results.",
        f"Nobody tells beginners this about {topic}.",
        f"Watch me fix {topic} in under a minute.",
        f"If I started {topic} again, I would do this first.",
    ]
    assert len(set(templates)) == len(templates)
    lines = [f"Hooks for {topic}:"]
    lines.extend(f"{index}. {hook}"
                 for index, hook in enumerate(templates, 1))
    if niche or audience:
        who = audience or "your audience"
        lines.append(f"Tailored for {who}"
                     + (f" in {niche}." if niche else "."))
    lines.append("Drafts only. Nothing was posted.")
    return _result(state, "hooks", f"Generate hooks for {topic}",
                   "\n".join(lines))


def _script(state, ref):
    topic, idea = _resolve_topic(state, ref)
    if not topic:
        return _result(state, "script", "Draft a script outline",
                       "No saved idea matches that. "
                       "Try script outline for a topic in plain words.")
    niche = _pref(state, "niche")
    audience = _pref(state, "audience")
    pillar = idea["pillar"] if idea and idea["pillar"] else None
    lines = [f"Script outline for {topic}:"]
    if pillar:
        lines.append(f"Pillar: {pillar}")
    lines.append(f"Hook: Stop scrolling if {topic} still feels harder "
                 "than it should.")
    lines.append(f"Beat 1: Show the before state for {topic} and name "
                 "the one problem your viewer feels first.")
    lines.append("Beat 2: Walk through the fix step by step on screen, "
                 "one clear action at a time, no filler.")
    lines.append("Beat 3: Show the after result and the honest lesson, "
                 "including what did not work.")
    cta_who = f" for {audience}" if audience else ""
    lines.append(f"Call to action: Save this{cta_who}, try step one "
                 "today, and follow for the next part"
                 + (f" on {niche}." if niche else "."))
    lines.append("Draft only. Nothing was posted or published.")
    return _result(state, "script", f"Draft a script outline for {topic}",
                   "\n".join(lines))


def _hashtag_words(text):
    words = re.findall(r"[a-z0-9]+", (text or "").lower())
    return [w for w in words if w not in STOPWORDS and len(w) > 2]


def _caption(state, ref):
    topic, _idea = _resolve_topic(state, ref)
    if not topic:
        return _result(state, "caption", "Build a caption and hashtags",
                       "No saved idea matches that. "
                       "Try caption for a topic in plain words.")
    niche = _pref(state, "niche")
    audience = _pref(state, "audience")
    platform = _pref(state, "platform")
    max_tags = 8
    raw_max = _pref(state, "hashtag")
    if raw_max:
        match = re.search(r"\d+", raw_max)
        if match:
            max_tags = int(match.group(0))
    pool = []
    for word in (_hashtag_words(topic) + _hashtag_words(niche or "")
                 + ["creator", "contentcreator", "shortform",
                    "contenttips", "creatoreconomy"]):
        if word not in pool:
            pool.append(word)
    tags = ["#" + word for word in pool[:max_tags]]
    sentence = topic[0].upper() + topic[1:] if topic else topic
    lines = [f"Caption draft for {topic}:",
             f"{sentence}. The simple version, step by step, with the "
             "mistakes left in so you can skip them."]
    if audience:
        lines.append(f"Made for {audience}. Save this for your next "
                     "session and tell me which step you tried.")
    else:
        lines.append("Save this for your next session and tell me "
                     "which step you tried.")
    if platform:
        lines.append(f"Planned platform: {platform}.")
    lines.append("Hashtags: " + (" ".join(tags) if tags else "none"))
    lines.append("Draft only. Nothing was posted.")
    return _result(state, "caption",
                   f"Build a caption and hashtags for {topic}",
                   "\n".join(lines))


# ---------------------------------------------------------------- schedule

def _schedule_post(state, rest, today):
    match = re.match(
        r"(?:post\s+)?(.+?)\s+(?:on|for)\s+(\d{4}-\d{2}-\d{2})"
        r"(?:\s+(?:for|on|platform)\s+([a-zA-Z]+))?$",
        rest.strip(), re.I)
    if not match:
        return _result(
            state, "schedule_post", "Schedule a post",
            "Try: schedule morning routine on 2027-01-05 for instagram. "
            "Nothing was scheduled.")
    title = match.group(1).strip().strip(".")
    day = _parse_day(match.group(2))
    if not day:
        return _result(state, "schedule_post", "Schedule a post",
                       f"That date does not exist: {match.group(2)}. "
                       "Nothing was scheduled.")
    platform = (match.group(3) or _pref(state, "platform")
                or "unspecified").strip().lower()
    idea = _find_idea(state, title)
    clash = [s for s in state["schedule"]
             if s["date"] == day.isoformat()
             and s["platform"] == platform
             and platform != "unspecified"]
    entry = {"id": _next_id(state, "schedule"), "title": title,
             "ideaId": idea["id"] if idea else None,
             "date": day.isoformat(), "platform": platform}
    state["schedule"].append(entry)
    assert any(s["id"] == entry["id"] for s in state["schedule"])
    when = (day - today).days
    when_text = ("today" if when == 0 else "tomorrow" if when == 1
                 else f"in {when} days" if when > 0
                 else f"{-when} days ago")
    reply = (f"Scheduled #{entry['id']}: {title} on {day.isoformat()} "
             f"({when_text}) for {platform}. "
             "I only saved the plan. Nothing was posted.")
    if clash:
        names = ", ".join(f"#{s['id']} {s['title']}" for s in clash)
        reply += (f" Warning: same day, same platform clash with "
                  f"{names}. Both are saved; move one if that was "
                  "not the plan.")
    return _result(state, "schedule_post", f"Schedule {title}", reply)


def _list_schedule(state, today):
    upcoming = sorted([s for s in state["schedule"]
                       if s["date"] >= today.isoformat()],
                      key=lambda s: (s["date"], s["id"]))
    if not upcoming:
        return _result(state, "list_schedule", "List the posting schedule",
                       "No upcoming posts scheduled. Try: schedule "
                       "morning routine on 2027-01-05 for instagram")
    lines = ["Upcoming schedule, soonest first:"]
    for entry in upcoming:
        lines.append(f"- #{entry['id']} {entry['date']} "
                     f"{entry['platform']}: {entry['title']}")
    posting_days = _pref(state, "posting")
    if posting_days:
        lines.append(f"Your remembered posting days: {posting_days}.")
    return _result(state, "list_schedule", "List the posting schedule",
                   "\n".join(lines))


def _cancel_schedule(state, schedule_id):
    for entry in list(state["schedule"]):
        if entry["id"] == schedule_id:
            state["schedule"].remove(entry)
            assert all(s["id"] != schedule_id for s in state["schedule"])
            return _result(state, "cancel_schedule",
                           "Cancel a scheduled post",
                           f"Cancelled scheduled post #{schedule_id}: "
                           f"{entry['title']} on {entry['date']} "
                           f"for {entry['platform']}.")
    return _result(state, "cancel_schedule", "Cancel a scheduled post",
                   f"No scheduled post #{schedule_id} exists.")


# --------------------------------------------------------------- analytics

def _engagement_rate(entry):
    if not entry["views"]:
        return None
    return (entry["likes"] + entry["comments"]) / entry["views"] * 100


def _log_analytics(state, rest, today):
    match = re.match(
        r"(.+?)\s+views\s+([\d,]+)\s+likes\s+([\d,]+)"
        r"\s+comments\s+([\d,]+)$", rest.strip(), re.I)
    if not match:
        return _result(
            state, "log_analytics", "Log post analytics",
            "Try: log analytics for morning routine views 1000 "
            "likes 120 comments 15. Nothing was logged.")
    title = match.group(1).strip().strip(".")
    views, likes, comments = (int(part.replace(",", ""))
                              for part in match.groups()[1:])
    entry = {"id": _next_id(state, "analytics"), "title": title,
             "views": views, "likes": likes, "comments": comments,
             "date": today.isoformat()}
    state["analytics"].append(entry)
    assert state["analytics"][-1]["id"] == entry["id"]
    rate = _engagement_rate(entry)
    rate_text = (f" Engagement rate {rate:.2f}%." if rate is not None
                 else " Engagement rate cannot be computed from "
                      "0 views, so I will not invent one.")
    return _result(state, "log_analytics", f"Log analytics for {title}",
                   f"Logged #{entry['id']} {title}: {views} views, "
                   f"{likes} likes, {comments} comments.{rate_text}")


def _find_analytics(state, title):
    lowered = title.strip().lower()
    matches = [a for a in state["analytics"]
               if a["title"].lower() == lowered]
    if not matches:
        matches = [a for a in state["analytics"]
                   if lowered and lowered in a["title"].lower()]
    return matches[-1] if matches else None


def _engagement(state, title):
    entry = _find_analytics(state, title)
    if not entry:
        return _result(state, "engagement", "Engagement lookup",
                       f"No analytics logged for '{title.strip()}'. "
                       "Log real numbers first; I never invent stats.")
    rate = _engagement_rate(entry)
    if rate is None:
        return _result(state, "engagement", "Engagement lookup",
                       f"{entry['title']} has 0 views logged, so the "
                       "engagement rate would divide by zero. "
                       "I refuse to invent a number.")
    return _result(state, "engagement", "Engagement lookup",
                   f"{entry['title']}: {entry['views']} views, "
                   f"{entry['likes']} likes, {entry['comments']} "
                   f"comments. Engagement rate {rate:.2f}% "
                   "((likes + comments) / views).")


def _best_post(state):
    rated = [(rate, entry) for entry in state["analytics"]
             if (rate := _engagement_rate(entry)) is not None]
    if not rated:
        return _result(state, "best_post", "Find the best post",
                       "No post with views is logged yet, so there is "
                       "no honest best post. Log analytics first.")
    rate, entry = max(rated, key=lambda pair: (pair[0],
                                               pair[1]["views"]))
    return _result(state, "best_post", "Find the best post",
                   f"Best post by engagement: {entry['title']} at "
                   f"{rate:.2f}% ({entry['views']} views, "
                   f"{entry['likes']} likes, {entry['comments']} "
                   "comments), from your logged numbers only.")


def _analytics_report(state, today):
    if not state["analytics"]:
        return _result(state, "analytics_report", "Analytics report",
                       "No analytics logged yet. There is nothing "
                       "honest to report. Try: log analytics for "
                       "morning routine views 1000 likes 120 "
                       "comments 15")
    total_views = sum(a["views"] for a in state["analytics"])
    total_likes = sum(a["likes"] for a in state["analytics"])
    total_comments = sum(a["comments"] for a in state["analytics"])
    week_start = (today - timedelta(days=6)).isoformat()
    week = [a for a in state["analytics"]
            if week_start <= a["date"] <= today.isoformat()]
    lines = [f"Analytics report from {len(state['analytics'])} "
             "logged post(s):",
             f"Totals: {total_views} views, {total_likes} likes, "
             f"{total_comments} comments."]
    if total_views:
        overall = (total_likes + total_comments) / total_views * 100
        lines.append(f"Overall engagement rate {overall:.2f}%.")
    else:
        lines.append("Overall engagement cannot be computed from "
                     "0 total views.")
    lines.append(f"Last 7 days: {len(week)} post(s), "
                 f"{sum(a['views'] for a in week)} views, "
                 f"{sum(a['likes'] for a in week)} likes, "
                 f"{sum(a['comments'] for a in week)} comments.")
    lines.append(_best_post(state)["reply"])
    return _result(state, "analytics_report", "Analytics report",
                   "\n".join(lines))


# --------------------------------------------------------------- repurpose

def _repurpose(state, ref):
    topic, _idea = _resolve_topic(state, ref)
    if not topic:
        return _result(state, "repurpose", "Repurpose plan",
                       "No saved idea matches that. "
                       "Try repurpose a topic in plain words.")
    niche = _pref(state, "niche")
    lines = [f"Repurpose plan for {topic}:"]
    lines.append(f"- Short video: open with the strongest hook for "
                 f"{topic}, show the fix in three quick steps, end "
                 "with one save worthy summary frame.")
    lines.append(f"- Carousel: slide 1 the problem with {topic}, "
                 "slides 2 to 4 one step each with a photo or "
                 "screenshot, final slide the checklist to save.")
    lines.append(f"- Long post: the full story behind {topic}, what "
                 "you tried, what failed, the numbers you actually "
                 "saw, and the lesson"
                 + (f" for {niche}." if niche else "."))
    lines.append(f"- Story: a poll asking who struggles with {topic}, "
                 "one behind the scenes clip, then a question box "
                 "for the next part.")
    lines.append("Draft plan only. Nothing was posted anywhere.")
    return _result(state, "repurpose", f"Repurpose plan for {topic}",
                   "\n".join(lines))


# ------------------------------------------------------------------- deals

def _add_deal(state, rest):
    match = re.match(
        r"(?:with\s+)?(.+?)\s+(?:amount|for)\s+\$?([\d,]+(?:\.\d{1,2})?)"
        r"\s+due\s+(\d{4}-\d{2}-\d{2})$", rest.strip(), re.I)
    if not match:
        return _result(state, "add_deal", "Add a sponsorship deal",
                       "Try: add deal Acme amount 500 due 2027-01-10. "
                       "Nothing was saved, and I never contact brands.")
    brand = match.group(1).strip().strip(".")
    amount = float(match.group(2).replace(",", ""))
    due = _parse_day(match.group(3))
    if not due:
        return _result(state, "add_deal", "Add a sponsorship deal",
                       f"That due date does not exist: "
                       f"{match.group(3)}. Nothing was saved.")
    deal = {"id": _next_id(state, "deal"), "brand": brand,
            "amount": amount, "due": due.isoformat(),
            "status": "pending"}
    state["deals"].append(deal)
    assert state["deals"][-1]["id"] == deal["id"]
    return _result(state, "add_deal", f"Add deal with {brand}",
                   f"Saved deal #{deal['id']}: {brand}, "
                   f"${_fmt_money(amount)}, due {due.isoformat()} "
                   "[pending]. I only tracked it. Nobody was contacted.")


def _pending_total(state):
    return sum(d["amount"] for d in state["deals"]
               if d["status"] != "paid")


def _list_deals(state):
    if not state["deals"]:
        return _result(state, "list_deals", "List sponsorship deals",
                       "No sponsorship deals tracked yet. Try: add "
                       "deal Acme amount 500 due 2027-01-10")
    lines = ["Sponsorship deals, soonest due first:"]
    for deal in sorted(state["deals"], key=lambda d: (d["due"],
                                                      d["id"])):
        lines.append(f"- #{deal['id']} {deal['brand']} "
                     f"${_fmt_money(deal['amount'])} due "
                     f"{deal['due']} [{deal['status']}]")
    lines.append(f"Total pending (not yet paid): "
                 f"${_fmt_money(_pending_total(state))}.")
    return _result(state, "list_deals", "List sponsorship deals",
                   "\n".join(lines))


def _act_deal(state, deal_id, verb):
    for deal in state["deals"]:
        if deal["id"] == deal_id:
            if deal["status"] == verb:
                return _result(state, "act_deal", "Update a deal",
                               f"Deal #{deal_id} ({deal['brand']}) is "
                               f"already {verb}. Nothing changed.")
            if deal["status"] == "paid" and verb == "delivered":
                return _result(state, "act_deal", "Update a deal",
                               f"Deal #{deal_id} ({deal['brand']}) is "
                               "already paid, so it cannot go back to "
                               "delivered. Nothing changed.")
            deal["status"] = verb
            assert deal["status"] == verb
            return _result(state, "act_deal", "Update a deal",
                           f"Deal #{deal_id} ({deal['brand']}, "
                           f"${_fmt_money(deal['amount'])}) marked "
                           f"{verb}. Total pending now "
                           f"${_fmt_money(_pending_total(state))}.")
    return _result(state, "act_deal", "Update a deal",
                   f"No deal #{deal_id} exists.")


# ------------------------------------------- memory, approvals, reminders

def _remember(state, rest):
    match = re.match(r"(.+?)\s+is\s+(.+)$", rest.strip(), re.I)
    if not match:
        return _result(state, "remember", "Save a preference",
                       "Try: remember niche is fitness")
    key = match.group(1).strip().lower()
    value = match.group(2).strip()
    state["preferences"][key] = value
    assert state["preferences"][key] == value
    return _result(state, "remember", "Save a preference",
                   f"Remembered: {key} is {value}.")


def _show_memory(state):
    if not state["preferences"]:
        return _result(state, "show_memory",
                       "Show remembered preferences",
                       "Nothing remembered yet. "
                       "Try: remember niche is fitness")
    lines = ["What I remember:"]
    for key in sorted(state["preferences"]):
        lines.append(f"- {key} is {state['preferences'][key]}")
    return _result(state, "show_memory", "Show remembered preferences",
                   "\n".join(lines))


def _forget_one(state, key):
    key = key.strip().lower()
    for saved in list(state["preferences"]):
        if saved == key or key in saved:
            value = state["preferences"].pop(saved)
            assert saved not in state["preferences"]
            return _result(state, "forget_one", "Forget a preference",
                           f"Forgot: {saved} is {value}.")
    return _result(state, "forget_one", "Forget a preference",
                   f"Nothing remembered matches '{key}'. "
                   "Nothing changed.")


def _request_approval(state, action, label, consequence, now):
    approval = {
        "id": _next_id(state, "approval"), "action": action,
        "label": label, "risk": "high", "consequence": consequence,
        "status": "pending", "note": None,
        "createdAt": now.isoformat(),
        "expiresAt": (now + timedelta(hours=APPROVAL_EXPIRY_HOURS))
        .isoformat(),
    }
    state["approvals"].append(approval)
    return _result(
        state, "request_approval", f"Approval needed: {label}",
        f"Approval #{approval['id']} needed before I {label}. "
        f"Risk: high. {consequence} "
        f"Say approve {approval['id']} or reject {approval['id']}. "
        f"It expires in {APPROVAL_EXPIRY_HOURS} hours. "
        "Nothing has been deleted yet.")


def _expire_approvals(state, now):
    for approval in state["approvals"]:
        if approval["status"] == "pending" and \
                approval["expiresAt"] < now.isoformat():
            approval["status"] = "expired"


def _list_approvals(state, now):
    _expire_approvals(state, now)
    pending = [a for a in state["approvals"] if a["status"] == "pending"]
    if not pending:
        return _result(state, "list_approvals", "List approvals",
                       "Approval inbox is empty. Nothing is waiting.")
    lines = ["Waiting for your yes:"]
    for approval in pending:
        lines.append(f"- #{approval['id']} {approval['label']} "
                     f"(risk {approval['risk']}). "
                     f"{approval['consequence']}")
    return _result(state, "list_approvals", "List approvals",
                   "\n".join(lines))


def _act_approval(state, approval_id, verb, note, now):
    _expire_approvals(state, now)
    for approval in state["approvals"]:
        if approval["id"] != approval_id:
            continue
        if approval["status"] != "pending":
            return _result(state, "act_approval", "Act on approval",
                           f"Approval #{approval_id} is already "
                           f"{approval['status']}. Nothing changed.")
        if verb == "reject":
            approval["status"] = "rejected"
            return _result(state, "act_approval", "Reject approval",
                           f"Rejected #{approval_id} "
                           f"({approval['label']}). "
                           "Nothing was deleted.")
        if verb == "snooze":
            approval["expiresAt"] = (
                now + timedelta(hours=APPROVAL_EXPIRY_HOURS)).isoformat()
            return _result(state, "act_approval", "Snooze approval",
                           f"Snoozed #{approval_id} for another "
                           f"{APPROVAL_EXPIRY_HOURS} hours.")
        if verb == "edit":
            approval["note"] = note
            return _result(state, "act_approval", "Edit approval",
                           f"Note saved on approval #{approval_id}: "
                           f"{note}")
        approval["status"] = "approved"
        action = approval["action"]
        if action == "delete_all_ideas":
            count = len(state["ideas"])
            state["ideas"] = []
            assert state["ideas"] == []
            done = f"Deleted all {count} saved ideas."
        elif action == "clear_analytics":
            count = len(state["analytics"])
            state["analytics"] = []
            assert state["analytics"] == []
            done = f"Cleared {count} analytics log entries."
        elif action == "clear_memory":
            count = len(state["preferences"])
            state["preferences"] = {}
            assert state["preferences"] == {}
            done = f"Cleared {count} remembered preferences."
        else:
            done = "Approved."
        return _result(state, "act_approval", "Approve and verify",
                       f"Approved #{approval_id}. {done} "
                       "Verified against saved state.")
    return _result(state, "act_approval", "Act on approval",
                   f"No approval #{approval_id} exists.")


def _add_reminder(state, rest, today):
    match = re.match(r"(tomorrow|today)\s+to\s+(.+)$", rest.strip(), re.I)
    if match:
        due = today + timedelta(days=1 if match.group(1).lower()
                                == "tomorrow" else 0)
        title = match.group(2).strip()
    else:
        match = re.match(r"on\s+(\d{4}-\d{2}-\d{2})\s+to\s+(.+)$",
                         rest.strip(), re.I)
        if not match:
            return _result(state, "add_reminder", "Add a reminder",
                           "Try: remind me tomorrow to film the intro")
        due = _parse_day(match.group(1))
        if not due:
            return _result(state, "add_reminder", "Add a reminder",
                           "That date does not exist. Nothing was saved.")
        title = match.group(2).strip()
    reminder = {"id": _next_id(state, "reminder"), "title": title,
                "due": due.isoformat(), "done": False}
    state["reminders"].append(reminder)
    return _result(state, "add_reminder", "Add a reminder",
                   f"Reminder #{reminder['id']} set for "
                   f"{due.isoformat()}: {title}.")


def _list_reminders(state, today):
    open_items = [r for r in state["reminders"] if not r["done"]]
    if not open_items:
        return _result(state, "list_reminders", "List reminders",
                       "No open reminders.")
    lines = ["Open reminders:"]
    for reminder in sorted(open_items, key=lambda r: r["due"]):
        overdue = " (overdue)" if reminder["due"] < today.isoformat() \
            else ""
        lines.append(f"- #{reminder['id']} {reminder['due']} "
                     f"{reminder['title']}{overdue}")
    return _result(state, "list_reminders", "List reminders",
                   "\n".join(lines))


def _act_reminder(state, reminder_id, verb):
    for reminder in state["reminders"]:
        if reminder["id"] == reminder_id:
            if reminder["done"]:
                return _result(state, "act_reminder", "Act on reminder",
                               f"Reminder #{reminder_id} is already "
                               "closed.")
            reminder["done"] = True
            word = "Done" if verb == "done" else "Cancelled"
            return _result(state, "act_reminder", "Act on reminder",
                           f"{word}: reminder #{reminder_id} "
                           f"{reminder['title']}.")
    return _result(state, "act_reminder", "Act on reminder",
                   f"No reminder #{reminder_id} exists.")


def _add_follow_up(state, title, now):
    item = {"id": _next_id(state, "followUp"), "title": title.strip(),
            "done": False, "createdAt": now.isoformat()}
    state["followUps"].append(item)
    return _result(state, "add_follow_up", "Track a follow up",
                   f"Tracking follow up #{item['id']}: {item['title']}. "
                   "It stays open until you resolve it.")


def _list_follow_ups(state):
    open_items = [f for f in state["followUps"] if not f["done"]]
    if not open_items:
        return _result(state, "list_follow_ups", "List follow ups",
                       "No open follow ups.")
    lines = ["Open follow ups:"]
    lines.extend(f"- #{f['id']} {f['title']}" for f in open_items)
    return _result(state, "list_follow_ups", "List follow ups",
                   "\n".join(lines))


def _resolve_follow_up(state, follow_id):
    for item in state["followUps"]:
        if item["id"] == follow_id:
            if item["done"]:
                return _result(state, "resolve_follow_up",
                               "Resolve a follow up",
                               f"Follow up #{follow_id} is already "
                               "resolved.")
            item["done"] = True
            return _result(state, "resolve_follow_up",
                           "Resolve a follow up",
                           f"Resolved follow up #{follow_id}: "
                           f"{item['title']}.")
    return _result(state, "resolve_follow_up", "Resolve a follow up",
                   f"No follow up #{follow_id} exists.")


# ------------------------------------------------------- briefing and voice

def briefing(state, today):
    lines = [f"Creator briefing for {today.isoformat()}:"]
    todays = sorted([s for s in state["schedule"]
                     if s["date"] == today.isoformat()],
                    key=lambda s: s["id"])
    if todays:
        lines.append("Scheduled to post today:")
        lines.extend(f"- {s['platform']}: {s['title']}" for s in todays)
    upcoming = sorted([s for s in state["schedule"]
                       if s["date"] > today.isoformat()],
                      key=lambda s: (s["date"], s["id"]))[:3]
    if upcoming:
        lines.append("Next scheduled posts:")
        lines.extend(f"- {s['date']} {s['platform']}: {s['title']}"
                     for s in upcoming)
    if not todays and not upcoming:
        lines.append("No posts scheduled yet.")
    counts = {stage: sum(1 for i in state["ideas"]
                          if i["status"] == stage) for stage in STAGES}
    lines.append("Pipeline: " + ", ".join(
        f"{stage} {counts[stage]}" for stage in STAGES) + ".")
    pending_deals = [d for d in state["deals"]
                     if d["status"] != "paid"]
    lines.append(f"Pending deals: {len(pending_deals)} "
                 f"(${_fmt_money(_pending_total(state))} not yet paid).")
    due_reminders = [r for r in state["reminders"]
                     if not r["done"] and r["due"] <= today.isoformat()]
    if due_reminders:
        lines.append("Reminders due:")
        lines.extend(f"- {r['title']}" for r in due_reminders)
    open_follow = [f for f in state["followUps"] if not f["done"]]
    if open_follow:
        lines.append(f"Open follow ups: {len(open_follow)}")
    pending = [a for a in state["approvals"] if a["status"] == "pending"]
    if pending:
        lines.append(f"Approvals waiting: {len(pending)}")
    lines.append("Nothing is posted for you. You review and publish.")
    return "\n".join(lines)


def _voice_status():
    return ("Voice input and output depend on the platform. "
            "In the mobile and web app, use the microphone and speaker "
            "buttons where the browser or phone allows them. "
            "Here, typed input always works as the fallback.")


# ------------------------------------------------------------------- Gemini

def _gemini_answer(text):
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        return None
    url = ("https://generativelanguage.googleapis.com/v1beta/models/"
           f"{GEMINI_MODEL}:generateContent")
    payload = {"contents": [{"parts": [{"text":
        "You are ReelPilot, a creator helper assistant built by "
        "Aryanmouli Cherupalli. Answer plainly and briefly. Never "
        "claim you posted, published, sent, contacted a brand, or "
        "bought anything, and never invent analytics numbers. "
        f"User: {text}"}]}]}
    request = urllib.request.Request(
        url, data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json",
                 "x-goog-api-key": key}, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            data = json.loads(response.read().decode("utf-8"))
        parts = data["candidates"][0]["content"]["parts"]
        answer = "".join(part.get("text", "") for part in parts).strip()
        return answer or None
    except Exception:
        return None


def _general(state, text):
    answer = _gemini_answer(text)
    if answer:
        return _result(state, "gemini", "Ask Gemini", answer)
    return _result(
        state, "offline_demo", "Offline demo mode",
        "Offline demo mode: no working Gemini key is set, so I cannot "
        "answer general questions live. Every local creator tool still "
        "works. Say help for commands, or set GEMINI_API_KEY in the "
        "environment for live Gemini answers.")


# -------------------------------------------------------------------- router

def handle(state, text, now=None):
    """Understand the request, plan the step, use the tool, report back."""
    moment = _now(now)
    today = moment.date()
    raw = (text or "").strip()
    lower = raw.lower().rstrip(".")
    if not raw:
        return _result(state, "help", "Show help", HELP_TEXT)
    if lower in ("help", "commands", "what can you do"):
        return _result(state, "help", "Show help", HELP_TEXT)
    if lower in ("voice", "voice status"):
        return _result(state, "voice", "Voice status", _voice_status())
    if lower in ("briefing", "creator briefing", "daily briefing"):
        return _result(state, "briefing", "Daily creator briefing",
                       briefing(state, today))
    match = re.match(r"add idea\s+(.+)$", raw, re.I)
    if match:
        return _add_idea(state, match.group(1), today)
    if lower in ("ideas", "list ideas", "pipeline", "ideas bank",
                 "content pipeline"):
        return _list_ideas(state)
    match = re.match(r"(?:move|mark|set)\s+idea\s+(.+?)\s+"
                     r"(?:to|as|status)\s+([a-zA-Z]+)$", raw, re.I)
    if match:
        return _move_idea(state, match.group(1), match.group(2))
    match = re.match(r"(?:hooks?|hook ideas|generate hooks)\s+"
                     r"(?:for|about|on)\s+(.+)$", raw, re.I)
    if match:
        return _hooks(state, match.group(1))
    match = re.match(r"(?:script outline|outline|script)\s+"
                     r"(?:for|about|on)\s+(.+)$", raw, re.I)
    if match:
        return _script(state, match.group(1))
    match = re.match(r"caption(?:\s+and\s+hashtags)?\s+"
                     r"(?:for|about|on)\s+(.+)$", raw, re.I)
    if match:
        return _caption(state, match.group(1))
    if lower in ("schedule", "posting schedule", "upcoming posts",
                 "scheduled posts"):
        return _list_schedule(state, today)
    match = re.match(r"schedule\s+(.+)$", raw, re.I)
    if match:
        return _schedule_post(state, match.group(1), today)
    match = re.match(r"cancel scheduled post\s+(\d+)$", raw, re.I)
    if match:
        return _cancel_schedule(state, int(match.group(1)))
    match = re.match(r"log\s+(?:analytics|stats|post)\s+"
                     r"(?:for\s+)?(.+)$", raw, re.I)
    if match:
        return _log_analytics(state, match.group(1), today)
    match = re.match(r"engagement\s+(?:for|on)\s+(.+)$", raw, re.I)
    if match:
        return _engagement(state, match.group(1))
    if lower in ("best post", "best performing post"):
        return _best_post(state)
    if lower in ("analytics", "analytics report", "weekly analytics",
                 "weekly report", "stats"):
        return _analytics_report(state, today)
    match = re.match(r"repurpose(?:\s+plan)?\s+"
                     r"(?:for\s+|about\s+)?(.+)$", raw, re.I)
    if match:
        return _repurpose(state, match.group(1))
    match = re.match(r"add\s+(?:deal|sponsorship)\s+(.+)$", raw, re.I)
    if match:
        return _add_deal(state, match.group(1))
    match = re.match(r"sponsorship\s+(with\s+.+)$", raw, re.I)
    if match:
        return _add_deal(state, match.group(1))
    if lower in ("deals", "sponsorships", "brand deals",
                 "sponsorship deals"):
        return _list_deals(state)
    match = re.match(r"(?:mark\s+)?(delivered|paid)\s+deal\s+(\d+)$",
                     raw, re.I)
    if match:
        return _act_deal(state, int(match.group(2)),
                         match.group(1).lower())
    match = re.match(r"deal\s+(\d+)\s+(delivered|paid)$", raw, re.I)
    if match:
        return _act_deal(state, int(match.group(1)),
                         match.group(2).lower())
    match = re.match(r"remember\s+(.+)$", raw, re.I)
    if match:
        return _remember(state, match.group(1))
    if lower in ("what do you remember", "memory", "preferences"):
        return _show_memory(state)
    if lower in ("forget everything", "clear memory"):
        return _request_approval(
            state, "clear_memory", "clear all remembered preferences",
            "Every remembered preference will be erased.", moment)
    match = re.match(r"forget\s+(.+)$", raw, re.I)
    if match:
        return _forget_one(state, match.group(1))
    if lower == "delete all ideas":
        return _request_approval(
            state, "delete_all_ideas", "delete all saved ideas",
            f"All {len(state['ideas'])} saved ideas will be removed.",
            moment)
    if lower in ("clear analytics", "delete all analytics"):
        return _request_approval(
            state, "clear_analytics", "clear the analytics log",
            f"All {len(state['analytics'])} analytics entries will "
            "be erased.", moment)
    if lower in ("approvals", "approval inbox"):
        return _list_approvals(state, moment)
    match = re.match(r"(approve|reject|snooze approval)\s+(\d+)$",
                     raw, re.I)
    if match:
        verb = match.group(1).lower().split()[0]
        return _act_approval(state, int(match.group(2)), verb, None,
                             moment)
    match = re.match(r"edit approval\s+(\d+)\s+(.+)$", raw, re.I)
    if match:
        return _act_approval(state, int(match.group(1)), "edit",
                             match.group(2).strip(), moment)
    match = re.match(r"remind me\s+(.+)$", raw, re.I)
    if match:
        return _add_reminder(state, match.group(1), today)
    if lower == "reminders":
        return _list_reminders(state, today)
    match = re.match(r"(done|cancel) reminder\s+(\d+)$", raw, re.I)
    if match:
        return _act_reminder(state, int(match.group(2)),
                             match.group(1).lower())
    match = re.match(r"follow up on\s+(.+)$", raw, re.I)
    if match:
        return _add_follow_up(state, match.group(1), moment)
    if lower in ("follow ups", "followups"):
        return _list_follow_ups(state)
    match = re.match(r"resolve follow up\s+(\d+)$", raw, re.I)
    if match:
        return _resolve_follow_up(state, int(match.group(1)))
    return _general(state, raw)
