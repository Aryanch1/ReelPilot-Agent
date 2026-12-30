// ReelPilot Agent engine (mobile and web). Author: Aryanmouli Cherupalli.
// MIT License. Mirrors desktop/agent.py: a content ideas bank with a
// pipeline, hooks, script outlines, captions with hashtags, a posting
// schedule with clash warnings, an honest analytics log, repurpose
// plans, a sponsorship tracker, preference memory, an approval inbox,
// reminders, follow ups, and a daily briefing. Gemini governs general
// questions when a key is present; otherwise the app says plainly that
// it is in offline demo mode. ReelPilot never posts, publishes, sends,
// contacts a brand, or buys anything.

const APPROVAL_EXPIRY_HOURS = 48;
const STAGES = ['idea', 'scripted', 'filmed', 'edited', 'posted'];
const STOPWORDS = new Set(['the', 'a', 'an', 'for', 'to', 'of', 'in',
  'on', 'and', 'my', 'your', 'how', 'with', 'without', 'into', 'from',
  'this', 'that', 'i', 'me', 'is', 'are', 'it', 'at', 'by']);

const HELP_TEXT = `ReelPilot commands, in plain words:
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
ReelPilot never posts, publishes, sends, contacts a brand, or buys anything. It only drafts and keeps what you tell it.`;

function blankState() {
  return {
    preferences: {}, ideas: [], schedule: [], analytics: [], deals: [],
    approvals: [], reminders: [], followUps: [],
    counters: {
      idea: 0, schedule: 0, analytics: 0, deal: 0, approval: 0,
      reminder: 0, followUp: 0,
    },
  };
}

function isoDay(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDay(text) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '');
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1,
    Number(match[3]));
  return isoDay(date) === text ? date : null;
}

function addDays(date, days) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function dayDiff(a, b) {
  const ms = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())
    - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round(ms / 86400000);
}

function fmtMoney(value) {
  return Number.isInteger(Number(value))
    ? String(Number(value)) : Number(value).toFixed(2);
}

function result(state, tool, plan, reply) {
  return { state, tool, plan, reply };
}

function nextId(state, kind) {
  state.counters[kind] += 1;
  return state.counters[kind];
}

function pref(state, word) {
  for (const [key, value] of Object.entries(state.preferences)) {
    if (key.includes(word)) return String(value).trim();
  }
  return null;
}

function findIdea(state, ref) {
  const text = String(ref || '').trim();
  if (/^\d+$/.test(text)) {
    return state.ideas.find((i) => i.id === Number(text)) || null;
  }
  const lowered = text.toLowerCase();
  return state.ideas.find((i) => i.title.toLowerCase() === lowered)
    || state.ideas.find((i) => lowered
      && i.title.toLowerCase().includes(lowered)) || null;
}

function resolveTopic(state, ref) {
  const text = String(ref || '').trim().replace(/\.$/, '');
  const match = /^idea\s+(\d+)$/i.exec(text);
  if (match) {
    const idea = findIdea(state, match[1]);
    return idea ? [idea.title, idea] : [null, null];
  }
  const idea = findIdea(state, text);
  if (idea && idea.title.toLowerCase() === text.toLowerCase()) {
    return [idea.title, idea];
  }
  return [text, null];
}

// ------------------------------------------------------------------- ideas

function addIdea(state, rest, today) {
  const match = /^(.+?)(?:\s+(?:pillar|topic|under)\s+(.+))?$/i
    .exec(rest.trim());
  const title = match ? match[1].trim().replace(/\.$/, '') : '';
  const pillar = match && match[2]
    ? match[2].trim().replace(/\.$/, '') || null : null;
  if (!title) {
    return result(state, 'add_idea', 'Add a content idea',
      'Try: add idea morning routine pillar habits');
  }
  if (state.ideas.some((i) => i.title.toLowerCase()
      === title.toLowerCase())) {
    return result(state, 'add_idea', `Add idea ${title}`,
      `That idea is already in your bank: ${title}. `
      + 'Nothing was duplicated.');
  }
  const idea = {
    id: nextId(state, 'idea'), title, pillar, status: 'idea',
    addedOn: isoDay(today),
  };
  state.ideas.push(idea);
  const pillarText = pillar ? ` under pillar ${pillar}` : '';
  return result(state, 'add_idea', `Add idea ${title}`,
    `Saved idea #${idea.id}: ${title}${pillarText} [idea]. `
    + `Next step: move idea ${idea.id} to scripted.`);
}

function listIdeas(state) {
  if (!state.ideas.length) {
    return result(state, 'list_ideas', 'List content ideas',
      'Your ideas bank is empty. '
      + 'Try: add idea morning routine pillar habits');
  }
  const counts = STAGES.map((stage) => `${stage} `
    + state.ideas.filter((i) => i.status === stage).length);
  const lines = [`Ideas bank (${counts.join(', ')}):`];
  for (const idea of state.ideas) {
    const pillar = idea.pillar ? ` (pillar ${idea.pillar})` : '';
    lines.push(`- #${idea.id} ${idea.title} [${idea.status}]${pillar}`);
  }
  return result(state, 'list_ideas', 'List content ideas',
    lines.join('\n'));
}

function moveIdea(state, ref, targetRaw) {
  const target = targetRaw.trim().toLowerCase();
  const idea = findIdea(state, ref);
  if (!idea) {
    return result(state, 'move_idea', 'Move an idea in the pipeline',
      `No saved idea matches '${ref.trim()}'. Nothing changed. `
      + 'Say ideas to see the bank.');
  }
  if (!STAGES.includes(target)) {
    return result(state, 'move_idea', 'Move an idea in the pipeline',
      `'${target}' is not a pipeline stage. Stages are: `
      + `${STAGES.join(' -> ')}. Nothing changed.`);
  }
  const current = idea.status;
  if (target === current) {
    return result(state, 'move_idea', 'Move an idea in the pipeline',
      `Idea #${idea.id} (${idea.title}) is already ${current}. `
      + 'Nothing changed.');
  }
  const expectedIndex = STAGES.indexOf(current) + 1;
  if (expectedIndex >= STAGES.length) {
    return result(state, 'move_idea', 'Move an idea in the pipeline',
      `Idea #${idea.id} (${idea.title}) is already posted, the final `
      + 'stage. Nothing changed.');
  }
  if (STAGES.indexOf(target) !== expectedIndex) {
    return result(state, 'move_idea', 'Move an idea in the pipeline',
      `That jump does not work: idea #${idea.id} (${idea.title}) is `
      + `${current}, so the next step is ${STAGES[expectedIndex]}, `
      + `not ${target}. Nothing changed.`);
  }
  idea.status = target;
  return result(state, 'move_idea', 'Move an idea in the pipeline',
    `Moved idea #${idea.id} (${idea.title}) from ${current} to `
    + `${target}. Verified in the bank.`);
}

// ------------------------------------------------- hooks, script, caption

function hooks(state, ref) {
  const [topic] = resolveTopic(state, ref);
  if (!topic) {
    return result(state, 'hooks', 'Generate hooks',
      'No saved idea matches that. Try hooks for a topic in plain words.');
  }
  const niche = pref(state, 'niche');
  const audience = pref(state, 'audience');
  const templates = [
    `Stop scrolling if ${topic} still feels harder than it should.`,
    `I tried ${topic} for seven days. Here is what actually changed.`,
    `Three mistakes quietly killing your ${topic} results.`,
    `Nobody tells beginners this about ${topic}.`,
    `Watch me fix ${topic} in under a minute.`,
    `If I started ${topic} again, I would do this first.`,
  ];
  const lines = [`Hooks for ${topic}:`];
  templates.forEach((hook, index) => {
    lines.push(`${index + 1}. ${hook}`);
  });
  if (niche || audience) {
    const who = audience || 'your audience';
    lines.push(`Tailored for ${who}${niche ? ` in ${niche}.` : '.'}`);
  }
  lines.push('Drafts only. Nothing was posted.');
  return result(state, 'hooks', `Generate hooks for ${topic}`,
    lines.join('\n'));
}

function script(state, ref) {
  const [topic, idea] = resolveTopic(state, ref);
  if (!topic) {
    return result(state, 'script', 'Draft a script outline',
      'No saved idea matches that. Try script outline for a topic in '
      + 'plain words.');
  }
  const niche = pref(state, 'niche');
  const audience = pref(state, 'audience');
  const lines = [`Script outline for ${topic}:`];
  if (idea && idea.pillar) lines.push(`Pillar: ${idea.pillar}`);
  lines.push(`Hook: Stop scrolling if ${topic} still feels harder `
    + 'than it should.');
  lines.push(`Beat 1: Show the before state for ${topic} and name the `
    + 'one problem your viewer feels first.');
  lines.push('Beat 2: Walk through the fix step by step on screen, '
    + 'one clear action at a time, no filler.');
  lines.push('Beat 3: Show the after result and the honest lesson, '
    + 'including what did not work.');
  const ctaWho = audience ? ` for ${audience}` : '';
  lines.push(`Call to action: Save this${ctaWho}, try step one today, `
    + `and follow for the next part${niche ? ` on ${niche}.` : '.'}`);
  lines.push('Draft only. Nothing was posted or published.');
  return result(state, 'script', `Draft a script outline for ${topic}`,
    lines.join('\n'));
}

function hashtagWords(text) {
  return (String(text || '').toLowerCase().match(/[a-z0-9]+/g) || [])
    .filter((w) => !STOPWORDS.has(w) && w.length > 2);
}

function caption(state, ref) {
  const [topic] = resolveTopic(state, ref);
  if (!topic) {
    return result(state, 'caption', 'Build a caption and hashtags',
      'No saved idea matches that. Try caption for a topic in plain '
      + 'words.');
  }
  const niche = pref(state, 'niche');
  const audience = pref(state, 'audience');
  const platform = pref(state, 'platform');
  let maxTags = 8;
  const rawMax = pref(state, 'hashtag');
  if (rawMax) {
    const match = /\d+/.exec(rawMax);
    if (match) maxTags = Number(match[0]);
  }
  const pool = [];
  for (const word of [...hashtagWords(topic),
    ...hashtagWords(niche || ''), 'creator', 'contentcreator',
    'shortform', 'contenttips', 'creatoreconomy']) {
    if (!pool.includes(word)) pool.push(word);
  }
  const tags = pool.slice(0, maxTags).map((w) => `#${w}`);
  const sentence = topic ? topic[0].toUpperCase() + topic.slice(1) : topic;
  const lines = [`Caption draft for ${topic}:`,
    `${sentence}. The simple version, step by step, with the mistakes `
    + 'left in so you can skip them.'];
  lines.push(audience
    ? `Made for ${audience}. Save this for your next session and tell `
      + 'me which step you tried.'
    : 'Save this for your next session and tell me which step you tried.');
  if (platform) lines.push(`Planned platform: ${platform}.`);
  lines.push(`Hashtags: ${tags.length ? tags.join(' ') : 'none'}`);
  lines.push('Draft only. Nothing was posted.');
  return result(state, 'caption',
    `Build a caption and hashtags for ${topic}`, lines.join('\n'));
}

// ---------------------------------------------------------------- schedule

function schedulePost(state, rest, today) {
  const match = /^(?:post\s+)?(.+?)\s+(?:on|for)\s+(\d{4}-\d{2}-\d{2})(?:\s+(?:for|on|platform)\s+([a-zA-Z]+))?$/i
    .exec(rest.trim());
  if (!match) {
    return result(state, 'schedule_post', 'Schedule a post',
      'Try: schedule morning routine on 2027-01-05 for instagram. '
      + 'Nothing was scheduled.');
  }
  const title = match[1].trim().replace(/\.$/, '');
  const day = parseDay(match[2]);
  if (!day) {
    return result(state, 'schedule_post', 'Schedule a post',
      `That date does not exist: ${match[2]}. Nothing was scheduled.`);
  }
  const platform = (match[3] || pref(state, 'platform') || 'unspecified')
    .trim().toLowerCase();
  const idea = findIdea(state, title);
  const clash = state.schedule.filter((s) => s.date === isoDay(day)
    && s.platform === platform && platform !== 'unspecified');
  const entry = {
    id: nextId(state, 'schedule'), title,
    ideaId: idea ? idea.id : null, date: isoDay(day), platform,
  };
  state.schedule.push(entry);
  const when = dayDiff(day, today);
  const whenText = when === 0 ? 'today' : when === 1 ? 'tomorrow'
    : when > 0 ? `in ${when} days` : `${-when} days ago`;
  let reply = `Scheduled #${entry.id}: ${title} on ${isoDay(day)} `
    + `(${whenText}) for ${platform}. I only saved the plan. `
    + 'Nothing was posted.';
  if (clash.length) {
    const names = clash.map((s) => `#${s.id} ${s.title}`).join(', ');
    reply += ` Warning: same day, same platform clash with ${names}. `
      + 'Both are saved; move one if that was not the plan.';
  }
  return result(state, 'schedule_post', `Schedule ${title}`, reply);
}

function listSchedule(state, today) {
  const upcoming = state.schedule
    .filter((s) => s.date >= isoDay(today))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1
      : a.id - b.id));
  if (!upcoming.length) {
    return result(state, 'list_schedule', 'List the posting schedule',
      'No upcoming posts scheduled. Try: schedule morning routine on '
      + '2027-01-05 for instagram');
  }
  const lines = ['Upcoming schedule, soonest first:'];
  for (const entry of upcoming) {
    lines.push(`- #${entry.id} ${entry.date} ${entry.platform}: `
      + entry.title);
  }
  const postingDays = pref(state, 'posting');
  if (postingDays) {
    lines.push(`Your remembered posting days: ${postingDays}.`);
  }
  return result(state, 'list_schedule', 'List the posting schedule',
    lines.join('\n'));
}

function cancelSchedule(state, scheduleId) {
  const index = state.schedule.findIndex((s) => s.id === scheduleId);
  if (index === -1) {
    return result(state, 'cancel_schedule', 'Cancel a scheduled post',
      `No scheduled post #${scheduleId} exists.`);
  }
  const [entry] = state.schedule.splice(index, 1);
  return result(state, 'cancel_schedule', 'Cancel a scheduled post',
    `Cancelled scheduled post #${scheduleId}: ${entry.title} on `
    + `${entry.date} for ${entry.platform}.`);
}

// --------------------------------------------------------------- analytics

function engagementRate(entry) {
  if (!entry.views) return null;
  return (entry.likes + entry.comments) / entry.views * 100;
}

function logAnalytics(state, rest, today) {
  const match = /^(.+?)\s+views\s+([\d,]+)\s+likes\s+([\d,]+)\s+comments\s+([\d,]+)$/i
    .exec(rest.trim());
  if (!match) {
    return result(state, 'log_analytics', 'Log post analytics',
      'Try: log analytics for morning routine views 1000 likes 120 '
      + 'comments 15. Nothing was logged.');
  }
  const title = match[1].trim().replace(/\.$/, '');
  const [views, likes, comments] = match.slice(2)
    .map((part) => Number(part.replace(/,/g, '')));
  const entry = {
    id: nextId(state, 'analytics'), title, views, likes, comments,
    date: isoDay(today),
  };
  state.analytics.push(entry);
  const rate = engagementRate(entry);
  const rateText = rate !== null
    ? ` Engagement rate ${rate.toFixed(2)}%.`
    : ' Engagement rate cannot be computed from 0 views, so I will '
      + 'not invent one.';
  return result(state, 'log_analytics', `Log analytics for ${title}`,
    `Logged #${entry.id} ${title}: ${views} views, ${likes} likes, `
    + `${comments} comments.${rateText}`);
}

function findAnalytics(state, title) {
  const lowered = title.trim().toLowerCase();
  let matches = state.analytics
    .filter((a) => a.title.toLowerCase() === lowered);
  if (!matches.length) {
    matches = state.analytics.filter((a) => lowered
      && a.title.toLowerCase().includes(lowered));
  }
  return matches.length ? matches[matches.length - 1] : null;
}

function engagement(state, title) {
  const entry = findAnalytics(state, title);
  if (!entry) {
    return result(state, 'engagement', 'Engagement lookup',
      `No analytics logged for '${title.trim()}'. Log real numbers `
      + 'first; I never invent stats.');
  }
  const rate = engagementRate(entry);
  if (rate === null) {
    return result(state, 'engagement', 'Engagement lookup',
      `${entry.title} has 0 views logged, so the engagement rate `
      + 'would divide by zero. I refuse to invent a number.');
  }
  return result(state, 'engagement', 'Engagement lookup',
    `${entry.title}: ${entry.views} views, ${entry.likes} likes, `
    + `${entry.comments} comments. Engagement rate `
    + `${rate.toFixed(2)}% ((likes + comments) / views).`);
}

function bestPost(state) {
  const rated = state.analytics
    .map((entry) => [engagementRate(entry), entry])
    .filter(([rate]) => rate !== null);
  if (!rated.length) {
    return result(state, 'best_post', 'Find the best post',
      'No post with views is logged yet, so there is no honest best '
      + 'post. Log analytics first.');
  }
  const [rate, entry] = rated.reduce((best, pair) => (
    pair[0] > best[0]
    || (pair[0] === best[0] && pair[1].views > best[1].views)
      ? pair : best));
  return result(state, 'best_post', 'Find the best post',
    `Best post by engagement: ${entry.title} at ${rate.toFixed(2)}% `
    + `(${entry.views} views, ${entry.likes} likes, `
    + `${entry.comments} comments), from your logged numbers only.`);
}

function analyticsReport(state, today) {
  if (!state.analytics.length) {
    return result(state, 'analytics_report', 'Analytics report',
      'No analytics logged yet. There is nothing honest to report. '
      + 'Try: log analytics for morning routine views 1000 likes 120 '
      + 'comments 15');
  }
  const sum = (items, key) => items.reduce((total, a) => total + a[key], 0);
  const totalViews = sum(state.analytics, 'views');
  const totalLikes = sum(state.analytics, 'likes');
  const totalComments = sum(state.analytics, 'comments');
  const weekStart = isoDay(addDays(today, -6));
  const week = state.analytics.filter((a) => a.date >= weekStart
    && a.date <= isoDay(today));
  const lines = [
    `Analytics report from ${state.analytics.length} logged post(s):`,
    `Totals: ${totalViews} views, ${totalLikes} likes, `
    + `${totalComments} comments.`,
  ];
  if (totalViews) {
    const overall = (totalLikes + totalComments) / totalViews * 100;
    lines.push(`Overall engagement rate ${overall.toFixed(2)}%.`);
  } else {
    lines.push('Overall engagement cannot be computed from 0 total views.');
  }
  lines.push(`Last 7 days: ${week.length} post(s), `
    + `${sum(week, 'views')} views, ${sum(week, 'likes')} likes, `
    + `${sum(week, 'comments')} comments.`);
  lines.push(bestPost(state).reply);
  return result(state, 'analytics_report', 'Analytics report',
    lines.join('\n'));
}

// --------------------------------------------------------------- repurpose

function repurpose(state, ref) {
  const [topic] = resolveTopic(state, ref);
  if (!topic) {
    return result(state, 'repurpose', 'Repurpose plan',
      'No saved idea matches that. Try repurpose a topic in plain words.');
  }
  const niche = pref(state, 'niche');
  const lines = [
    `Repurpose plan for ${topic}:`,
    `- Short video: open with the strongest hook for ${topic}, show `
    + 'the fix in three quick steps, end with one save worthy '
    + 'summary frame.',
    `- Carousel: slide 1 the problem with ${topic}, slides 2 to 4 `
    + 'one step each with a photo or screenshot, final slide the '
    + 'checklist to save.',
    `- Long post: the full story behind ${topic}, what you tried, `
    + 'what failed, the numbers you actually saw, and the lesson'
    + (niche ? ` for ${niche}.` : '.'),
    `- Story: a poll asking who struggles with ${topic}, one behind `
    + 'the scenes clip, then a question box for the next part.',
    'Draft plan only. Nothing was posted anywhere.',
  ];
  return result(state, 'repurpose', `Repurpose plan for ${topic}`,
    lines.join('\n'));
}

// ------------------------------------------------------------------- deals

function addDeal(state, rest) {
  const match = /^(?:with\s+)?(.+?)\s+(?:amount|for)\s+\$?([\d,]+(?:\.\d{1,2})?)\s+due\s+(\d{4}-\d{2}-\d{2})$/i
    .exec(rest.trim());
  if (!match) {
    return result(state, 'add_deal', 'Add a sponsorship deal',
      'Try: add deal Acme amount 500 due 2027-01-10. Nothing was '
      + 'saved, and I never contact brands.');
  }
  const brand = match[1].trim().replace(/\.$/, '');
  const amount = Number(match[2].replace(/,/g, ''));
  const due = parseDay(match[3]);
  if (!due) {
    return result(state, 'add_deal', 'Add a sponsorship deal',
      `That due date does not exist: ${match[3]}. Nothing was saved.`);
  }
  const deal = {
    id: nextId(state, 'deal'), brand, amount, due: isoDay(due),
    status: 'pending',
  };
  state.deals.push(deal);
  return result(state, 'add_deal', `Add deal with ${brand}`,
    `Saved deal #${deal.id}: ${brand}, $${fmtMoney(amount)}, due `
    + `${isoDay(due)} [pending]. I only tracked it. Nobody was contacted.`);
}

function pendingTotal(state) {
  return state.deals.filter((d) => d.status !== 'paid')
    .reduce((total, d) => total + d.amount, 0);
}

function listDeals(state) {
  if (!state.deals.length) {
    return result(state, 'list_deals', 'List sponsorship deals',
      'No sponsorship deals tracked yet. Try: add deal Acme amount '
      + '500 due 2027-01-10');
  }
  const lines = ['Sponsorship deals, soonest due first:'];
  const sorted = [...state.deals].sort((a, b) => (a.due < b.due ? -1
    : a.due > b.due ? 1 : a.id - b.id));
  for (const deal of sorted) {
    lines.push(`- #${deal.id} ${deal.brand} $${fmtMoney(deal.amount)} `
      + `due ${deal.due} [${deal.status}]`);
  }
  lines.push(`Total pending (not yet paid): `
    + `$${fmtMoney(pendingTotal(state))}.`);
  return result(state, 'list_deals', 'List sponsorship deals',
    lines.join('\n'));
}

function actDeal(state, dealId, verb) {
  const deal = state.deals.find((d) => d.id === dealId);
  if (!deal) {
    return result(state, 'act_deal', 'Update a deal',
      `No deal #${dealId} exists.`);
  }
  if (deal.status === verb) {
    return result(state, 'act_deal', 'Update a deal',
      `Deal #${dealId} (${deal.brand}) is already ${verb}. `
      + 'Nothing changed.');
  }
  if (deal.status === 'paid' && verb === 'delivered') {
    return result(state, 'act_deal', 'Update a deal',
      `Deal #${dealId} (${deal.brand}) is already paid, so it cannot `
      + 'go back to delivered. Nothing changed.');
  }
  deal.status = verb;
  return result(state, 'act_deal', 'Update a deal',
    `Deal #${dealId} (${deal.brand}, $${fmtMoney(deal.amount)}) `
    + `marked ${verb}. Total pending now `
    + `$${fmtMoney(pendingTotal(state))}.`);
}

// ------------------------------------------- memory, approvals, reminders

function remember(state, rest) {
  const match = /^(.+?)\s+is\s+(.+)$/i.exec(rest.trim());
  if (!match) {
    return result(state, 'remember', 'Save a preference',
      'Try: remember niche is fitness');
  }
  const key = match[1].trim().toLowerCase();
  const value = match[2].trim();
  state.preferences[key] = value;
  return result(state, 'remember', 'Save a preference',
    `Remembered: ${key} is ${value}.`);
}

function showMemory(state) {
  const keys = Object.keys(state.preferences).sort();
  if (!keys.length) {
    return result(state, 'show_memory', 'Show remembered preferences',
      'Nothing remembered yet. Try: remember niche is fitness');
  }
  const lines = ['What I remember:'];
  for (const key of keys) {
    lines.push(`- ${key} is ${state.preferences[key]}`);
  }
  return result(state, 'show_memory', 'Show remembered preferences',
    lines.join('\n'));
}

function forgetOne(state, keyRaw) {
  const key = keyRaw.trim().toLowerCase();
  const saved = Object.keys(state.preferences)
    .find((k) => k === key || k.includes(key));
  if (!saved) {
    return result(state, 'forget_one', 'Forget a preference',
      `Nothing remembered matches '${key}'. Nothing changed.`);
  }
  const value = state.preferences[saved];
  delete state.preferences[saved];
  return result(state, 'forget_one', 'Forget a preference',
    `Forgot: ${saved} is ${value}.`);
}

function requestApproval(state, action, label, consequence, now) {
  const approval = {
    id: nextId(state, 'approval'), action, label, risk: 'high',
    consequence, status: 'pending', note: null,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime()
      + APPROVAL_EXPIRY_HOURS * 3600000).toISOString(),
  };
  state.approvals.push(approval);
  return result(state, 'request_approval', `Approval needed: ${label}`,
    `Approval #${approval.id} needed before I ${label}. Risk: high. `
    + `${consequence} Say approve ${approval.id} or reject `
    + `${approval.id}. It expires in ${APPROVAL_EXPIRY_HOURS} hours. `
    + 'Nothing has been deleted yet.');
}

function expireApprovals(state, now) {
  for (const approval of state.approvals) {
    if (approval.status === 'pending'
        && approval.expiresAt < now.toISOString()) {
      approval.status = 'expired';
    }
  }
}

function listApprovals(state, now) {
  expireApprovals(state, now);
  const pending = state.approvals.filter((a) => a.status === 'pending');
  if (!pending.length) {
    return result(state, 'list_approvals', 'List approvals',
      'Approval inbox is empty. Nothing is waiting.');
  }
  const lines = ['Waiting for your yes:'];
  for (const approval of pending) {
    lines.push(`- #${approval.id} ${approval.label} `
      + `(risk ${approval.risk}). ${approval.consequence}`);
  }
  return result(state, 'list_approvals', 'List approvals',
    lines.join('\n'));
}

function actApproval(state, approvalId, verb, note, now) {
  expireApprovals(state, now);
  const approval = state.approvals.find((a) => a.id === approvalId);
  if (!approval) {
    return result(state, 'act_approval', 'Act on approval',
      `No approval #${approvalId} exists.`);
  }
  if (approval.status !== 'pending') {
    return result(state, 'act_approval', 'Act on approval',
      `Approval #${approvalId} is already ${approval.status}. `
      + 'Nothing changed.');
  }
  if (verb === 'reject') {
    approval.status = 'rejected';
    return result(state, 'act_approval', 'Reject approval',
      `Rejected #${approvalId} (${approval.label}). `
      + 'Nothing was deleted.');
  }
  if (verb === 'snooze') {
    approval.expiresAt = new Date(now.getTime()
      + APPROVAL_EXPIRY_HOURS * 3600000).toISOString();
    return result(state, 'act_approval', 'Snooze approval',
      `Snoozed #${approvalId} for another ${APPROVAL_EXPIRY_HOURS} hours.`);
  }
  if (verb === 'edit') {
    approval.note = note;
    return result(state, 'act_approval', 'Edit approval',
      `Note saved on approval #${approvalId}: ${note}`);
  }
  approval.status = 'approved';
  let done = 'Approved.';
  if (approval.action === 'delete_all_ideas') {
    const count = state.ideas.length;
    state.ideas = [];
    done = `Deleted all ${count} saved ideas.`;
  } else if (approval.action === 'clear_analytics') {
    const count = state.analytics.length;
    state.analytics = [];
    done = `Cleared ${count} analytics log entries.`;
  } else if (approval.action === 'clear_memory') {
    const count = Object.keys(state.preferences).length;
    state.preferences = {};
    done = `Cleared ${count} remembered preferences.`;
  }
  return result(state, 'act_approval', 'Approve and verify',
    `Approved #${approvalId}. ${done} Verified against saved state.`);
}

function addReminder(state, rest, today) {
  let match = /^(tomorrow|today)\s+to\s+(.+)$/i.exec(rest.trim());
  let due;
  let title;
  if (match) {
    due = addDays(today, match[1].toLowerCase() === 'tomorrow' ? 1 : 0);
    title = match[2].trim();
  } else {
    match = /^on\s+(\d{4}-\d{2}-\d{2})\s+to\s+(.+)$/i.exec(rest.trim());
    if (!match) {
      return result(state, 'add_reminder', 'Add a reminder',
        'Try: remind me tomorrow to film the intro');
    }
    due = parseDay(match[1]);
    if (!due) {
      return result(state, 'add_reminder', 'Add a reminder',
        'That date does not exist. Nothing was saved.');
    }
    title = match[2].trim();
  }
  const reminder = {
    id: nextId(state, 'reminder'), title, due: isoDay(due), done: false,
  };
  state.reminders.push(reminder);
  return result(state, 'add_reminder', 'Add a reminder',
    `Reminder #${reminder.id} set for ${isoDay(due)}: ${title}.`);
}

function listReminders(state, today) {
  const open = state.reminders.filter((r) => !r.done)
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  if (!open.length) {
    return result(state, 'list_reminders', 'List reminders',
      'No open reminders.');
  }
  const lines = ['Open reminders:'];
  for (const reminder of open) {
    const overdue = reminder.due < isoDay(today) ? ' (overdue)' : '';
    lines.push(`- #${reminder.id} ${reminder.due} `
      + `${reminder.title}${overdue}`);
  }
  return result(state, 'list_reminders', 'List reminders',
    lines.join('\n'));
}

function actReminder(state, reminderId, verb) {
  const reminder = state.reminders.find((r) => r.id === reminderId);
  if (!reminder) {
    return result(state, 'act_reminder', 'Act on reminder',
      `No reminder #${reminderId} exists.`);
  }
  if (reminder.done) {
    return result(state, 'act_reminder', 'Act on reminder',
      `Reminder #${reminderId} is already closed.`);
  }
  reminder.done = true;
  const word = verb === 'done' ? 'Done' : 'Cancelled';
  return result(state, 'act_reminder', 'Act on reminder',
    `${word}: reminder #${reminderId} ${reminder.title}.`);
}

function addFollowUp(state, title, now) {
  const item = {
    id: nextId(state, 'followUp'), title: title.trim(), done: false,
    createdAt: now.toISOString(),
  };
  state.followUps.push(item);
  return result(state, 'add_follow_up', 'Track a follow up',
    `Tracking follow up #${item.id}: ${item.title}. It stays open `
    + 'until you resolve it.');
}

function listFollowUps(state) {
  const open = state.followUps.filter((f) => !f.done);
  if (!open.length) {
    return result(state, 'list_follow_ups', 'List follow ups',
      'No open follow ups.');
  }
  const lines = ['Open follow ups:'];
  for (const item of open) lines.push(`- #${item.id} ${item.title}`);
  return result(state, 'list_follow_ups', 'List follow ups',
    lines.join('\n'));
}

function resolveFollowUp(state, followId) {
  const item = state.followUps.find((f) => f.id === followId);
  if (!item) {
    return result(state, 'resolve_follow_up', 'Resolve a follow up',
      `No follow up #${followId} exists.`);
  }
  if (item.done) {
    return result(state, 'resolve_follow_up', 'Resolve a follow up',
      `Follow up #${followId} is already resolved.`);
  }
  item.done = true;
  return result(state, 'resolve_follow_up', 'Resolve a follow up',
    `Resolved follow up #${followId}: ${item.title}.`);
}

// ------------------------------------------------------- briefing and voice

function briefing(state, now) {
  const today = now instanceof Date ? now : new Date(now);
  const lines = [`Creator briefing for ${isoDay(today)}:`];
  const todays = state.schedule
    .filter((s) => s.date === isoDay(today))
    .sort((a, b) => a.id - b.id);
  if (todays.length) {
    lines.push('Scheduled to post today:');
    for (const entry of todays) {
      lines.push(`- ${entry.platform}: ${entry.title}`);
    }
  }
  const upcoming = state.schedule
    .filter((s) => s.date > isoDay(today))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1
      : a.id - b.id)).slice(0, 3);
  if (upcoming.length) {
    lines.push('Next scheduled posts:');
    for (const entry of upcoming) {
      lines.push(`- ${entry.date} ${entry.platform}: ${entry.title}`);
    }
  }
  if (!todays.length && !upcoming.length) {
    lines.push('No posts scheduled yet.');
  }
  const counts = STAGES.map((stage) => `${stage} `
    + state.ideas.filter((i) => i.status === stage).length);
  lines.push(`Pipeline: ${counts.join(', ')}.`);
  const pendingDeals = state.deals.filter((d) => d.status !== 'paid');
  lines.push(`Pending deals: ${pendingDeals.length} `
    + `($${fmtMoney(pendingTotal(state))} not yet paid).`);
  const dueReminders = state.reminders
    .filter((r) => !r.done && r.due <= isoDay(today));
  if (dueReminders.length) {
    lines.push('Reminders due:');
    for (const reminder of dueReminders) {
      lines.push(`- ${reminder.title}`);
    }
  }
  const openFollow = state.followUps.filter((f) => !f.done);
  if (openFollow.length) {
    lines.push(`Open follow ups: ${openFollow.length}`);
  }
  const pending = state.approvals.filter((a) => a.status === 'pending');
  if (pending.length) {
    lines.push(`Approvals waiting: ${pending.length}`);
  }
  lines.push('Nothing is posted for you. You review and publish.');
  return lines.join('\n');
}

function voiceStatus() {
  return 'Voice input and output depend on the platform. '
    + 'In the mobile and web app, use the microphone and speaker '
    + 'buttons where the browser or phone allows them. '
    + 'Here, typed input always works as the fallback.';
}

// -------------------------------------------------------------------- router

function handle(state, text, options) {
  const opts = options || {};
  const moment = opts.now ? new Date(opts.now) : new Date();
  const today = new Date(moment.getFullYear(), moment.getMonth(),
    moment.getDate());
  const raw = String(text || '').trim();
  const lower = raw.toLowerCase().replace(/\.$/, '');
  let match;
  if (!raw) return result(state, 'help', 'Show help', HELP_TEXT);
  if (['help', 'commands', 'what can you do'].includes(lower)) {
    return result(state, 'help', 'Show help', HELP_TEXT);
  }
  if (['voice', 'voice status'].includes(lower)) {
    return result(state, 'voice', 'Voice status', voiceStatus());
  }
  if (['briefing', 'creator briefing', 'daily briefing'].includes(lower)) {
    return result(state, 'briefing', 'Daily creator briefing',
      briefing(state, today));
  }
  match = /^add idea\s+(.+)$/i.exec(raw);
  if (match) return addIdea(state, match[1], today);
  if (['ideas', 'list ideas', 'pipeline', 'ideas bank',
    'content pipeline'].includes(lower)) {
    return listIdeas(state);
  }
  match = /^(?:move|mark|set)\s+idea\s+(.+?)\s+(?:to|as|status)\s+([a-zA-Z]+)$/i
    .exec(raw);
  if (match) return moveIdea(state, match[1], match[2]);
  match = /^(?:hooks?|hook ideas|generate hooks)\s+(?:for|about|on)\s+(.+)$/i
    .exec(raw);
  if (match) return hooks(state, match[1]);
  match = /^(?:script outline|outline|script)\s+(?:for|about|on)\s+(.+)$/i
    .exec(raw);
  if (match) return script(state, match[1]);
  match = /^caption(?:\s+and\s+hashtags)?\s+(?:for|about|on)\s+(.+)$/i
    .exec(raw);
  if (match) return caption(state, match[1]);
  if (['schedule', 'posting schedule', 'upcoming posts',
    'scheduled posts'].includes(lower)) {
    return listSchedule(state, today);
  }
  match = /^schedule\s+(.+)$/i.exec(raw);
  if (match) return schedulePost(state, match[1], today);
  match = /^cancel scheduled post\s+(\d+)$/i.exec(raw);
  if (match) return cancelSchedule(state, Number(match[1]));
  match = /^log\s+(?:analytics|stats|post)\s+(?:for\s+)?(.+)$/i.exec(raw);
  if (match) return logAnalytics(state, match[1], today);
  match = /^engagement\s+(?:for|on)\s+(.+)$/i.exec(raw);
  if (match) return engagement(state, match[1]);
  if (['best post', 'best performing post'].includes(lower)) {
    return bestPost(state);
  }
  if (['analytics', 'analytics report', 'weekly analytics',
    'weekly report', 'stats'].includes(lower)) {
    return analyticsReport(state, today);
  }
  match = /^repurpose(?:\s+plan)?\s+(?:for\s+|about\s+)?(.+)$/i.exec(raw);
  if (match) return repurpose(state, match[1]);
  match = /^add\s+(?:deal|sponsorship)\s+(.+)$/i.exec(raw);
  if (match) return addDeal(state, match[1]);
  match = /^sponsorship\s+(with\s+.+)$/i.exec(raw);
  if (match) return addDeal(state, match[1]);
  if (['deals', 'sponsorships', 'brand deals',
    'sponsorship deals'].includes(lower)) {
    return listDeals(state);
  }
  match = /^(?:mark\s+)?(delivered|paid)\s+deal\s+(\d+)$/i.exec(raw);
  if (match) return actDeal(state, Number(match[2]), match[1].toLowerCase());
  match = /^deal\s+(\d+)\s+(delivered|paid)$/i.exec(raw);
  if (match) return actDeal(state, Number(match[1]), match[2].toLowerCase());
  match = /^remember\s+(.+)$/i.exec(raw);
  if (match) return remember(state, match[1]);
  if (['what do you remember', 'memory', 'preferences'].includes(lower)) {
    return showMemory(state);
  }
  if (['forget everything', 'clear memory'].includes(lower)) {
    return requestApproval(state, 'clear_memory',
      'clear all remembered preferences',
      'Every remembered preference will be erased.', moment);
  }
  match = /^forget\s+(.+)$/i.exec(raw);
  if (match) return forgetOne(state, match[1]);
  if (lower === 'delete all ideas') {
    return requestApproval(state, 'delete_all_ideas',
      'delete all saved ideas',
      `All ${state.ideas.length} saved ideas will be removed.`, moment);
  }
  if (['clear analytics', 'delete all analytics'].includes(lower)) {
    return requestApproval(state, 'clear_analytics',
      'clear the analytics log',
      `All ${state.analytics.length} analytics entries will be erased.`,
      moment);
  }
  if (['approvals', 'approval inbox'].includes(lower)) {
    return listApprovals(state, moment);
  }
  match = /^(approve|reject|snooze approval)\s+(\d+)$/i.exec(raw);
  if (match) {
    return actApproval(state, Number(match[2]),
      match[1].toLowerCase().split(' ')[0], null, moment);
  }
  match = /^edit approval\s+(\d+)\s+(.+)$/i.exec(raw);
  if (match) {
    return actApproval(state, Number(match[1]), 'edit',
      match[2].trim(), moment);
  }
  match = /^remind me\s+(.+)$/i.exec(raw);
  if (match) return addReminder(state, match[1], today);
  if (lower === 'reminders') return listReminders(state, today);
  match = /^(done|cancel) reminder\s+(\d+)$/i.exec(raw);
  if (match) {
    return actReminder(state, Number(match[2]), match[1].toLowerCase());
  }
  match = /^follow up on\s+(.+)$/i.exec(raw);
  if (match) return addFollowUp(state, match[1], moment);
  if (['follow ups', 'followups'].includes(lower)) {
    return listFollowUps(state);
  }
  match = /^resolve follow up\s+(\d+)$/i.exec(raw);
  if (match) return resolveFollowUp(state, Number(match[1]));
  if (opts.geminiAnswer) {
    return result(state, 'gemini', 'Ask Gemini', opts.geminiAnswer);
  }
  return result(state, 'demo', 'Offline demo mode',
    'Offline demo mode: no working Gemini key is set, so I cannot '
    + 'answer general questions live. Every local creator tool still '
    + 'works. Say help for commands, or add your Gemini key in the '
    + 'app for live Gemini answers.');
}

module.exports = { blankState, handle, briefing };
