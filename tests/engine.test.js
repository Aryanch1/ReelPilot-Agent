// ReelPilot engine tests. Author: Aryanmouli Cherupalli.
const test = require('node:test');
const assert = require('node:assert/strict');
const { blankState, handle, briefing } = require('../lib/engine');

const NOW = new Date(2026, 11, 30, 9, 30);
function run(state, command, now) {
  return handle(state, command, { now: now || NOW });
}

test('add idea with pillar and duplicate refusal', () => {
  const state = blankState();
  const result = run(state, 'add idea morning routine pillar habits');
  assert.match(result.reply, /Saved idea #1: morning routine under pillar habits/);
  const dup = run(state, 'add idea Morning Routine');
  assert.match(dup.reply, /already in your bank/);
  assert.equal(state.ideas.length, 1);
});

test('pipeline walk, skip refusal, invalid stage', () => {
  const state = blankState();
  run(state, 'add idea morning routine');
  assert.match(run(state, 'move idea 1 to filmed').reply,
    /next step is scripted, not filmed/);
  assert.match(run(state, 'move idea 1 to published').reply,
    /not a pipeline stage/);
  for (const stage of ['scripted', 'filmed', 'edited', 'posted']) {
    assert.match(run(state, `move idea 1 to ${stage}`).reply,
      new RegExp(`to ${stage}`));
  }
  assert.equal(state.ideas[0].status, 'posted');
  assert.match(run(state, 'move idea ghost to scripted').reply,
    /No saved idea matches/);
});

test('hooks distinct and tailored by memory', () => {
  const state = blankState();
  run(state, 'remember niche is fitness');
  run(state, 'remember audience is busy parents');
  const reply = run(state, 'hooks for morning routine').reply;
  const hooks = reply.split('\n').filter((l) => /^[1-6]\./.test(l));
  assert.equal(hooks.length, 6);
  assert.equal(new Set(hooks).size, 6);
  assert.match(reply, /Tailored for busy parents in fitness\./);
});

test('script outline has hook, beats and call to action', () => {
  const state = blankState();
  run(state, 'add idea morning routine pillar habits');
  const reply = run(state, 'script for idea 1').reply;
  for (const part of ['Hook:', 'Beat 1:', 'Beat 2:', 'Beat 3:',
    'Call to action:', 'Pillar: habits']) {
    assert.ok(reply.includes(part), part);
  }
});

test('caption hashtags respect remembered maximum', () => {
  const state = blankState();
  run(state, 'remember niche is home fitness');
  run(state, 'remember max hashtags is 3');
  const reply = run(state, 'caption for morning routine reset').reply;
  const tagLine = reply.split('\n')
    .find((l) => l.startsWith('Hashtags:'));
  assert.equal((tagLine.match(/#/g) || []).length, 3);
  assert.match(reply, /#morning/);
});

test('schedule soonest first with clash warning', () => {
  const state = blankState();
  run(state, 'schedule later post on 2027-01-10 for youtube');
  run(state, 'schedule sooner post on 2027-01-02 for instagram');
  const clash = run(state, 'schedule clash post on 2027-01-02 for instagram');
  assert.match(clash.reply, /clash/);
  const reply = run(state, 'schedule').reply;
  assert.ok(reply.indexOf('sooner post') < reply.indexOf('later post'));
  assert.match(run(state, 'schedule x on 2027-02-30 for instagram').reply,
    /does not exist/);
});

test('analytics engagement, zero views, best post, report', () => {
  const state = blankState();
  assert.match(run(state, 'analytics report').reply,
    /nothing honest to report/i);
  const logged = run(state,
    'log analytics for morning routine views 1000 likes 120 comments 15');
  assert.match(logged.reply, /Engagement rate 13\.50%/);
  run(state, 'log analytics for quiet post views 0 likes 0 comments 0');
  assert.match(run(state, 'engagement for quiet post').reply,
    /divide by zero/);
  run(state, 'log analytics for loved views 500 likes 100 comments 25');
  assert.match(run(state, 'best post').reply, /loved at 25\.00%/);
  const report = run(state, 'weekly analytics').reply;
  assert.match(report, /1500 views, 220 likes, 40 comments/);
  assert.match(report, /Last 7 days: 3 post\(s\)/);
});

test('repurpose gives four formats', () => {
  const state = blankState();
  const reply = run(state, 'repurpose morning routine').reply;
  for (const fmt of ['Short video:', 'Carousel:', 'Long post:', 'Story:']) {
    assert.ok(reply.includes(fmt), fmt);
  }
});

test('deals lifecycle and pending total', () => {
  const state = blankState();
  run(state, 'add deal Acme amount 500 due 2027-01-10');
  run(state, 'add sponsorship Beta for $250 due 2027-01-05');
  const reply = run(state, 'deals').reply;
  assert.ok(reply.indexOf('Beta') < reply.indexOf('Acme'));
  assert.match(reply, /Total pending \(not yet paid\): \$750\./);
  assert.match(run(state, 'mark delivered deal 1').reply,
    /Total pending now \$750/);
  assert.match(run(state, 'mark paid deal 1').reply,
    /Total pending now \$250/);
  assert.match(run(state, 'mark paid deal 9').reply, /No deal #9/);
});

test('memory view, forget one, clear needs approval', () => {
  const state = blankState();
  run(state, 'remember niche is fitness');
  run(state, 'remember platform is instagram');
  assert.match(run(state, 'what do you remember').reply,
    /niche is fitness/);
  run(state, 'forget niche');
  assert.equal(state.preferences.niche, undefined);
  run(state, 'forget everything');
  assert.equal(state.preferences.platform, 'instagram');
  run(state, 'approve 1');
  assert.deepEqual(state.preferences, {});
});

test('approval inbox gates delete all ideas and clear analytics', () => {
  const state = blankState();
  run(state, 'add idea one');
  run(state, 'log analytics for one views 10 likes 1 comments 0');
  const ask = run(state, 'delete all ideas');
  assert.match(ask.reply, /Risk: high/);
  assert.equal(state.ideas.length, 1);
  run(state, 'edit approval 1 keep pillars');
  run(state, 'snooze approval 1');
  assert.match(run(state, 'approvals').reply, /delete all saved ideas/);
  run(state, 'approve 1');
  assert.equal(state.ideas.length, 0);
  run(state, 'clear analytics');
  run(state, 'reject 2');
  assert.equal(state.analytics.length, 1);
});

test('approval expiry after 48 hours', () => {
  const state = blankState();
  run(state, 'add idea one');
  run(state, 'delete all ideas');
  const later = new Date(2027, 0, 5, 9, 30);
  assert.match(run(state, 'approve 1', later).reply, /already expired/);
  assert.equal(state.ideas.length, 1);
});

test('reminders, follow ups and briefing', () => {
  const state = blankState();
  run(state, 'add idea morning routine');
  run(state, 'schedule morning routine on 2026-12-30 for instagram');
  run(state, 'add deal Acme amount 500 due 2027-01-10');
  assert.match(run(state, 'remind me tomorrow to film').reply,
    /2026-12-31/);
  run(state, 'remind me today to edit');
  run(state, 'follow up on brand reply');
  const reply = briefing(state, NOW);
  assert.match(reply, /Scheduled to post today/);
  assert.match(reply, /Pipeline: idea 1/);
  assert.match(reply, /Pending deals: 1 \(\$500 not yet paid\)/);
  assert.match(reply, /Open follow ups: 1/);
  run(state, 'resolve follow up 1');
  assert.match(run(state, 'follow ups').reply, /No open follow ups/);
});

test('voice, help safety wording, offline demo and gemini passthrough', () => {
  const state = blankState();
  assert.match(run(state, 'voice').reply, /typed input/);
  assert.match(run(state, 'help').reply, /never posts, publishes, sends/);
  const demo = run(state, 'what is a good posting time');
  assert.equal(demo.tool, 'demo');
  assert.match(demo.reply, /Offline demo mode/);
  const live = handle(state, 'what is a good posting time',
    { now: NOW, geminiAnswer: 'Mornings often work well.' });
  assert.equal(live.tool, 'gemini');
  assert.equal(live.reply, 'Mornings often work well.');
});
