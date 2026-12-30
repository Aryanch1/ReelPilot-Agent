"""ReelPilot engine tests. Author: Aryanmouli Cherupalli."""

import os
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "desktop"))
import agent  # noqa: E402
from agent import blank_state, handle  # noqa: E402

NOW = datetime(2026, 12, 30, 9, 30, tzinfo=timezone.utc)


def run(state, command, now=NOW):
    return handle(state, command, now=now)


def test_add_idea_with_pillar():
    state = blank_state()
    result = run(state, "add idea morning routine pillar habits")
    assert "Saved idea #1: morning routine under pillar habits" \
        in result["reply"]
    assert state["ideas"][0]["status"] == "idea"


def test_add_idea_without_pillar():
    state = blank_state()
    run(state, "add idea desk setup tour")
    assert state["ideas"][0]["pillar"] is None


def test_duplicate_idea_refused():
    state = blank_state()
    run(state, "add idea morning routine")
    result = run(state, "add idea Morning Routine pillar habits")
    assert "already in your bank" in result["reply"]
    assert len(state["ideas"]) == 1


def test_list_ideas_counts():
    state = blank_state()
    run(state, "add idea one")
    run(state, "add idea two")
    run(state, "move idea 1 to scripted")
    reply = run(state, "ideas")["reply"]
    assert "idea 1, scripted 1" in reply
    assert "#2 two [idea]" in reply


def test_pipeline_full_walk():
    state = blank_state()
    run(state, "add idea morning routine")
    for stage in ("scripted", "filmed", "edited", "posted"):
        result = run(state, f"move idea 1 to {stage}")
        assert f"to {stage}" in result["reply"]
    assert state["ideas"][0]["status"] == "posted"


def test_pipeline_skip_refused():
    state = blank_state()
    run(state, "add idea morning routine")
    result = run(state, "move idea 1 to filmed")
    assert "next step is scripted, not filmed" in result["reply"]
    assert state["ideas"][0]["status"] == "idea"


def test_pipeline_backward_refused():
    state = blank_state()
    run(state, "add idea morning routine")
    run(state, "move idea 1 to scripted")
    result = run(state, "move idea 1 to idea")
    assert "Nothing changed" in result["reply"]
    assert state["ideas"][0]["status"] == "scripted"


def test_pipeline_unknown_idea():
    state = blank_state()
    result = run(state, "move idea ghost to scripted")
    assert "No saved idea matches" in result["reply"]


def test_pipeline_invalid_stage_wording():
    state = blank_state()
    run(state, "add idea morning routine")
    result = run(state, "move idea 1 to published")
    assert "not a pipeline stage" in result["reply"]
    assert state["ideas"][0]["status"] == "idea"


def test_pipeline_by_title_and_already_posted():
    state = blank_state()
    run(state, "add idea morning routine")
    result = run(state, "mark idea morning routine as scripted")
    assert "to scripted" in result["reply"]
    for stage in ("filmed", "edited", "posted"):
        run(state, f"move idea 1 to {stage}")
    result = run(state, "move idea 1 to posted")
    assert "already posted" in result["reply"]


def test_hooks_distinct_and_tailored():
    state = blank_state()
    run(state, "remember niche is fitness")
    run(state, "remember audience is busy parents")
    reply = run(state, "hooks for morning routine")["reply"]
    hooks = [line for line in reply.splitlines()
             if line[:2] in ("1.", "2.", "3.", "4.", "5.", "6.")]
    assert len(hooks) == 6
    assert len(set(hooks)) == 6
    assert "Tailored for busy parents in fitness." in reply
    assert "Nothing was posted" in reply


def test_script_outline_structure():
    state = blank_state()
    run(state, "remember niche is fitness")
    run(state, "add idea morning routine pillar habits")
    reply = run(state, "script for idea 1")["reply"]
    for part in ("Hook:", "Beat 1:", "Beat 2:", "Beat 3:",
                 "Call to action:", "Pillar: habits", "fitness"):
        assert part in reply


def test_script_unknown_idea_id():
    state = blank_state()
    reply = run(state, "script for idea 9")["reply"]
    assert "No saved idea matches" in reply


def test_caption_hashtags_from_topic_and_niche():
    state = blank_state()
    run(state, "remember niche is home fitness")
    reply = run(state, "caption for morning routine")["reply"]
    assert "#morning" in reply and "#routine" in reply
    assert "#home" in reply and "#fitness" in reply
    assert "Nothing was posted" in reply


def test_caption_respects_max_hashtags():
    state = blank_state()
    run(state, "remember max hashtags is 3")
    reply = run(state, "caption for morning routine reset")["reply"]
    tag_line = [line for line in reply.splitlines()
                if line.startswith("Hashtags:")][0]
    assert tag_line.count("#") == 3


def test_schedule_and_list_soonest_first():
    state = blank_state()
    run(state, "schedule later post on 2027-01-10 for youtube")
    run(state, "schedule sooner post on 2027-01-02 for instagram")
    reply = run(state, "schedule")["reply"]
    assert reply.index("sooner post") < reply.index("later post")
    assert "2027-01-02 instagram: sooner post" in reply


def test_schedule_clash_warning():
    state = blank_state()
    run(state, "schedule first on 2027-01-02 for instagram")
    result = run(state, "schedule second on 2027-01-02 for instagram")
    assert "clash" in result["reply"]
    assert len(state["schedule"]) == 2
    other = run(state, "schedule third on 2027-01-02 for youtube")
    assert "clash" not in other["reply"]


def test_schedule_invalid_date_refused():
    state = blank_state()
    result = run(state, "schedule post on 2027-02-30 for instagram")
    assert "does not exist" in result["reply"]
    assert state["schedule"] == []


def test_schedule_uses_remembered_platform_and_cancel():
    state = blank_state()
    run(state, "remember platform is tiktok")
    result = run(state, "schedule morning routine on 2027-01-02")
    assert "for tiktok" in result["reply"]
    cancelled = run(state, "cancel scheduled post 1")
    assert "Cancelled" in cancelled["reply"]
    assert state["schedule"] == []


def test_analytics_log_and_engagement_math():
    state = blank_state()
    result = run(state, "log analytics for morning routine views 1000 "
                        "likes 120 comments 15")
    assert "Engagement rate 13.50%" in result["reply"]
    reply = run(state, "engagement for morning routine")["reply"]
    assert "13.50%" in reply


def test_analytics_zero_views_refuses_divide():
    state = blank_state()
    result = run(state, "log analytics for quiet post views 0 "
                        "likes 0 comments 0")
    assert "cannot be computed from 0 views" in result["reply"]
    reply = run(state, "engagement for quiet post")["reply"]
    assert "divide by zero" in reply


def test_analytics_unknown_title_honest():
    state = blank_state()
    reply = run(state, "engagement for ghost")["reply"]
    assert "never invent stats" in reply


def test_best_post_by_engagement():
    state = blank_state()
    run(state, "log analytics for big views 10000 likes 100 comments 0")
    run(state, "log analytics for loved views 500 likes 100 comments 25")
    reply = run(state, "best post")["reply"]
    assert "loved" in reply and "25.00%" in reply


def test_analytics_report_totals_and_no_data():
    state = blank_state()
    assert "nothing honest to report" in \
        run(state, "analytics report")["reply"].lower()
    run(state, "log analytics for one views 1000 likes 90 comments 10")
    run(state, "log analytics for two views 500 likes 40 comments 10")
    reply = run(state, "weekly analytics")["reply"]
    assert "1500 views, 130 likes, 20 comments" in reply
    assert "Overall engagement rate 10.00%" in reply
    assert "Last 7 days: 2 post(s)" in reply


def test_repurpose_four_formats():
    state = blank_state()
    reply = run(state, "repurpose morning routine")["reply"]
    for fmt in ("Short video:", "Carousel:", "Long post:", "Story:"):
        assert fmt in reply
    assert "Nothing was posted" in reply


def test_deal_lifecycle_and_pending_total():
    state = blank_state()
    run(state, "add deal Acme amount 500 due 2027-01-10")
    run(state, "add sponsorship Beta for $250 due 2027-01-05")
    reply = run(state, "deals")["reply"]
    assert reply.index("Beta") < reply.index("Acme")
    assert "Total pending (not yet paid): $750." in reply
    delivered = run(state, "mark delivered deal 1")["reply"]
    assert "marked delivered" in delivered
    assert "Total pending now $750" in delivered
    paid = run(state, "mark paid deal 1")["reply"]
    assert "Total pending now $250" in paid
    assert state["deals"][0]["status"] == "paid"


def test_deal_invalid_and_unknown():
    state = blank_state()
    result = run(state, "add deal Acme amount 500 due 2027-02-30")
    assert "does not exist" in result["reply"]
    assert state["deals"] == []
    assert "No deal #9" in run(state, "mark paid deal 9")["reply"]


def test_memory_view_and_forget_one():
    state = blank_state()
    run(state, "remember niche is fitness")
    run(state, "remember posting days is monday wednesday friday")
    reply = run(state, "what do you remember")["reply"]
    assert "niche is fitness" in reply
    assert "posting days is monday wednesday friday" in reply
    run(state, "forget niche")
    assert "niche" not in state["preferences"]


def test_delete_all_ideas_needs_approval():
    state = blank_state()
    run(state, "add idea one")
    result = run(state, "delete all ideas")
    assert "Risk: high" in result["reply"]
    assert "Nothing has been deleted yet" in result["reply"]
    assert len(state["ideas"]) == 1
    approved = run(state, "approve 1")
    assert "Deleted all 1 saved ideas" in approved["reply"]
    assert "Verified against saved state" in approved["reply"]
    assert state["ideas"] == []


def test_clear_analytics_and_memory_approvals():
    state = blank_state()
    run(state, "log analytics for one views 10 likes 1 comments 0")
    run(state, "remember niche is fitness")
    run(state, "clear analytics")
    assert len(state["analytics"]) == 1
    run(state, "reject 1")
    assert len(state["analytics"]) == 1
    run(state, "forget everything")
    run(state, "approve 2")
    assert state["preferences"] == {}


def test_approval_edit_snooze_expiry():
    state = blank_state()
    run(state, "add idea one")
    run(state, "delete all ideas")
    edited = run(state, "edit approval 1 keep the pillar list")
    assert "Note saved" in edited["reply"]
    snoozed = run(state, "snooze approval 1")
    assert "another 48 hours" in snoozed["reply"]
    later = datetime(2027, 1, 5, tzinfo=timezone.utc)
    expired = run(state, "approve 1", now=later)
    assert "already expired" in expired["reply"]
    assert len(state["ideas"]) == 1


def test_reminders_and_follow_ups():
    state = blank_state()
    result = run(state, "remind me tomorrow to film the intro")
    assert "2026-12-31" in result["reply"]
    run(state, "follow up on brand reply")
    assert "brand reply" in run(state, "follow ups")["reply"]
    run(state, "resolve follow up 1")
    assert "No open follow ups" in run(state, "follow ups")["reply"]
    run(state, "cancel reminder 1")
    assert "No open reminders" in run(state, "reminders")["reply"]


def test_briefing_contents():
    state = blank_state()
    run(state, "add idea morning routine")
    run(state, "schedule morning routine on 2026-12-30 for instagram")
    run(state, "add deal Acme amount 500 due 2027-01-10")
    run(state, "remind me today to film")
    run(state, "follow up on brand reply")
    reply = run(state, "briefing")["reply"]
    assert "Scheduled to post today" in reply
    assert "Pipeline: idea 1" in reply
    assert "Pending deals: 1 ($500 not yet paid)" in reply
    assert "Reminders due" in reply
    assert "Open follow ups: 1" in reply


def test_voice_and_help_safety_wording():
    state = blank_state()
    assert "typed input" in run(state, "voice")["reply"]
    help_reply = run(state, "help")["reply"]
    assert "never posts, publishes, sends" in help_reply


def test_offline_demo_without_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    state = blank_state()
    result = run(state, "what is a good posting time")
    assert result["tool"] == "offline_demo"
    assert "Offline demo mode" in result["reply"]


def test_fake_key_falls_back_honestly(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key-for-test")

    def boom(*args, **kwargs):
        raise OSError("no network in tests")

    monkeypatch.setattr(agent.urllib.request, "urlopen", boom)
    state = blank_state()
    result = run(state, "what is a good posting time")
    assert result["tool"] == "offline_demo"
    assert "no working Gemini key" in result["reply"]


def test_local_tools_work_offline(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    state = blank_state()
    run(state, "add idea morning routine")
    assert "Hooks for morning routine" in \
        run(state, "hooks for morning routine")["reply"]
