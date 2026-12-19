/**
 * Hand-verified, offline-safe pre-computed outputs for Solo Year and Team Retro
 * sample datasets. Every citation quote matches the exact text in src/samples.js.
 */

export const DEMO_RESULTS = {
  solo: {
    analysis: {
      overallSummary:
        "Your 2027 shows a clear energy-and-focus cycle: when you protect workouts and narrow scope (April, May, November), both revenue and energy climb; when you overcommit (March, October), deep-work hours spike while workouts collapse and takeout spending surges. Evidence for June–August is very thin.",
      evidenceGaps: [
        "June, July, and August have no expense/habit CSV rows and only a single 1-line journal note, so summer patterns cannot be reliably analyzed.",
        "Day-job workload is mentioned in January but never tracked across the rest of the year, leaving a gap around external stressors.",
      ],
      patterns: [
        {
          id: "p1",
          title: "Overwork Triggers Health & Spend Collapse",
          insight:
            "Months with the highest deep-work hours (March: 64h, October: 58h) coincide with the lowest workout counts (2 and 4) and sharp spikes in takeout spending (₹35,000 and ₹32,000).",
          confidence: "high",
          evidence: [
            {
              source: "expenses-and-habits.csv",
              quote: "2027-03,Takeout & Delivery,35000,2,64",
            },
            {
              source: "expenses-and-habits.csv",
              quote: "2027-10,Takeout & Delivery,32000,4,58",
            },
          ],
        },
        {
          id: "p2",
          title: "Accountability & Recovery Drive Steady Output",
          insight:
            "In May and November, returning to 14–16 workouts/month and ~40 deep-work hours restored energy without burnout.",
          confidence: "high",
          evidence: [
            {
              source: "expenses-and-habits.csv",
              quote: "2027-05,Gym & Coaching,11500,16,40",
            },
            {
              source: "2027-journal-highlights.md",
              quote: "Nov 19: Dropped one freelance contract, automated onboarding emails, slept 7.5h/night again.",
            },
          ],
        },
      ],
      turningPoints: [
        {
          id: "t1",
          title: "April Scope Cut & First Paying Customer",
          insight:
            "Shifting from isolated building to talking with 5 real users unlocked your first ₹4,000/mo customer and lifted energy from 3/10 back to 8/10.",
          confidence: "high",
          evidence: [
            {
              source: "2027-journal-highlights.md",
              quote: "Apr 09: Cut scope in half and talked to 5 real users. First ₹4,000/mo paying customer! Energy: 8/10.",
            },
          ],
        },
        {
          id: "t2",
          title: "Summer Pause (Thinly Documented)",
          insight:
            "You paused the side project over June–August for travel and family, returning with renewed momentum in September—though details are sparse.",
          confidence: "thin",
          evidence: [
            {
              source: "2027-journal-highlights.md",
              quote: 'Jun-Aug: (Only 1 brief note: "Summer travel and family visits, paused side project.")',
            },
          ],
        },
      ],
      blindSpots: [
        {
          id: "b1",
          title: "Financial Anxiety Drives Overbooking",
          insight:
            "You treat extra freelance contracts as a safety net, but they immediately erode your sleep, workouts, and SaaS focus.",
          confidence: "medium",
          evidence: [
            {
              source: "2027-journal-highlights.md",
              quote: "Oct 28: Took on two freelance contracts at once to pad savings—immediately missed two gym weeks and felt scattered.",
            },
            {
              source: "private-therapy-and-salary-notes.txt",
              quote: "Oct 30: Panic about credit card bill (₹3,50,000) drove me to overbook freelance work.",
            },
          ],
        },
        {
          id: "b2",
          title: "Persistent Marketing Avoidance",
          insight:
            "Even after reaching ₹90,000 MRR, you still default to building features or taking contracts rather than consistent distribution.",
          confidence: "medium",
          evidence: [
            {
              source: "2027-journal-highlights.md",
              quote: "Dec 10: Ended year at ₹90,000 MRR. Proud of persistence, worried I still avoid marketing.",
            },
          ],
        },
      ],
    },
    qaFallback: {
      drained:
        "March and October drained you most:\n\n• **March** (`2027-journal-highlights.md`): \"Exhausted. Worked 3 weekends straight fixing auth bugs. Dropped gym completely. Energy: 3/10.\" In `expenses-and-habits.csv`, workouts dropped to `2` while deep-work hours hit `64` and takeout jumped to `₹35,000`.\n• **October** (`2027-journal-highlights.md`): \"Took on two freelance contracts at once to pad savings—immediately missed two gym weeks and felt scattered.\" Workouts fell to `4` and takeout hit `₹32,000`.\n\n*Note:* June–August data is too thin (1 brief note, no CSV rows) to assess energy levels there.",
      default:
        "Based on your loaded sources, your strongest months combined ~40 deep-work hours with 14–16 workouts (May, September, November). Your main energy drains were March (weekend auth bug crunch) and October (double freelance overbooking). Data for June–August is thin (only 1 note and no CSV rows).",
    },
    plan: {
      theme: "Sustainable Distribution Over Heroic Sprints",
      goals: [
        {
          goal: "Ship weekly marketing & user interviews without sacrificing recovery",
          justifyingFinding: "Persistent Marketing Avoidance + April Scope Cut (₹4,000/mo first customer)",
          twoWeekStep: "Book 2 user calls and publish 1 distribution post this Tuesday.",
          quarterlyMilestone: "Q1: 12 distribution touchpoints and ₹1,15,000 MRR.",
          capacityCheck: "Maintain ≤45 deep-work hrs/mo (unlike March's 64h burnout).",
          risk: "Slipping back into solitary feature building.",
          mitigation: "Block 2h Tuesday mornings on calendar before opening IDE.",
        },
        {
          goal: "Eliminate panic-driven freelance overbooking",
          justifyingFinding: "Financial Anxiety Drives Overbooking (Oct: 2 contracts, 4 workouts, ₹32,000 takeout)",
          twoWeekStep: "Set up a separate 2-month cash buffer sub-account.",
          quarterlyMilestone: "Q1: Zero concurrent freelance contracts when workouts < 12/mo.",
          capacityCheck: "Keep at least 14 workouts/mo as proved in May (16) and Nov (15).",
          risk: "Unexpected bill triggers taking a second contract.",
          mitigation: "48-hour cooling-off rule + ₹12,000/mo takeout alert.",
        },
        {
          goal: "Close the summer documentation gap",
          justifyingFinding: "Summer Pause (Jun–Aug had 0 CSV rows and 1 brief note)",
          twoWeekStep: "Create a 5-minute monthly check-in calendar reminder.",
          quarterlyMilestone: "Q2–Q3: 100% of months have ≥2 dated entries.",
          capacityCheck: "Requires <15 minutes per month even during travel.",
          risk: "Skipping logging during June–August travel.",
          mitigation: "Log a single 3-bullet voice/text note on the 1st of each month.",
        },
      ],
    },
    stories: {
      personal: `# 2027 in Review: Trading Heroic Sprints for Steady Craft

2027 started with late-night optimism and a classic builder trap: shipping features in isolation until March hit a wall of three straight weekends fixing auth bugs (64 deep-work hours, 2 workouts, ₹35,000 takeout). Cutting scope in half in April and talking to five real users changed everything—unlocking my first ₹4,000/month paying customer.

By December, the project reached ₹90,000 MRR. Just as important as the revenue was seeing the pattern in black and white: whenever I protected workouts (14–16/mo) and kept deep work around 40 hours (May, November), energy stayed high. Whenever I overbooked freelance contracts (October), focus scattered fast.

## Highlights
- **April:** Cut scope in half, interviewed 5 users, and landed the first ₹4,000/mo customer.
- **September:** Launched v2 onboarding and added 12 new paying users in two weeks.
- **November:** Automated onboarding emails and reclaimed 7.5 hours of sleep per night.
- **December:** Closed 2027 at ₹90,000 MRR.

## Looking Ahead to 2027
Next year's theme is **Sustainable Distribution Over Heroic Sprints**—keeping the steady rhythm that works while giving marketing consistent weekly time.`,
      team: `# 2027 Year-in-Review Update

This year proved that scope discipline and user feedback directly drive sustainable progress. After an overextended March crunch (64 deep-work hours, 3/10 energy), cutting scope in April and speaking with five users led to our first ₹4,000/month customer.

September's v2 onboarding launch brought 12 new paying users in two weeks, and November's onboarding automation stabilized weekly execution—ending the year at ₹90,000 MRR.

## Key Milestones
- First paying customer (₹4,000/mo) in April after 5 user interviews.
- 12 new paying users in September following v2 onboarding.
- ₹90,000 MRR by December 10.

## Focus for 2027
Prioritize weekly distribution and protected focus without overbooking capacity.`,
      linkedin: `2027 taught me a simple math equation: 64 deep-work hours + 2 workouts = burnout. 40 deep-work hours + 15 workouts = ₹90,000 MRR.

In March, I spent 3 weekends straight fixing auth bugs in isolation. Energy hit 3/10.
In April, I cut scope in half and talked to 5 real users. Result: first ₹4,000/mo paying customer.
In September, v2 onboarding brought 12 new paying users in 2 weeks.
By December: ₹90,000 MRR.

My 2027 rule: protect the weekly rhythm, skip the heroic sprints, and ship distribution every Tuesday.`,
    },
  },
  team: {
    analysis: {
      overallSummary:
        "The team's 2027 story shows a dramatic operational turnaround in Q2: cutting work-in-progress and introducing 2-week cooldowns eliminated production outages and lifted morale from 6/10 to 8.5/10. However, Q3 lacks formal retro records, and Q4 revealed a documentation gap during the AI search launch.",
      evidenceGaps: [
        "Q3 has no formal retrospective—only a single Slack mention about onboarding taking longer than expected.",
        "No quantitative support-ticket or latency metrics exist for Q1–Q3 to compare against Q4's 35% ticket increase.",
      ],
      patterns: [
        {
          id: "p1",
          title: "WIP Limits Directly Eliminate Outages",
          insight:
            "When parallel priorities were cut in Q2 (WIP limit of 2 epics + 2-week cooldowns), production outages dropped from 3 to 0 and morale rose from 6/10 to 8.5/10.",
          confidence: "high",
          evidence: [
            {
              source: "q1-q4-team-retro.md",
              quote: "Q1 Retro: Shipped 14 features, 3 production outages. Team morale: 6/10. Too many parallel priorities.",
            },
            {
              source: "q1-q4-team-retro.md",
              quote: "Q2 Retro: Adopted 2-week cooldowns and cut WIP limit to 2 epics. Outages dropped to 0. Morale: 8.5/10.",
            },
          ],
        },
      ],
      turningPoints: [
        {
          id: "t1",
          title: "February Scope Reset & Protected Maker Time",
          insight:
            "Cutting 4 stalled initiatives in February and launching No-Meeting Wednesdays in May created the space needed for Q2's reliability turnaround.",
          confidence: "high",
          evidence: [
            {
              source: "team-calendar-sample.ics",
              quote: "[20270210T100000Z] All-Hands Scope Reset — Cut 4 stalled initiatives",
            },
            {
              source: "team-calendar-sample.ics",
              quote: "[20270504T140000Z] No-Meeting Wednesdays Kickoff — Protected maker time",
            },
          ],
        },
      ],
      blindSpots: [
        {
          id: "b1",
          title: "Shipping Beta Features Ahead of Documentation",
          insight:
            "The team launched AI search beta to 40% of users while docs were still pending, causing support tickets to jump 35%.",
          confidence: "high",
          evidence: [
            {
              source: "q1-q4-team-retro.md",
              quote: "Q4 Retro: Launched AI search beta to 40% of users. Support tickets rose 35% because docs were outdated.",
            },
          ],
        },
      ],
    },
    qaFallback: {
      drained:
        "Q1 was the most draining quarter: shipping 14 features across too many parallel priorities led to 3 production outages and 6/10 team morale (`q1-q4-team-retro.md`). Adopting a 2-epic WIP limit and 2-week cooldowns in Q2 reversed this completely (0 outages, 8.5/10 morale).",
      default:
        "The team's biggest lever in 2027 was reducing WIP to 2 epics and adding 2-week cooldowns in Q2, which cut outages from 3 to 0. The main gap to address in 2027 is updating documentation before beta launches (Q4 tickets rose 35%) and capturing Q3-style onboarding retros.",
    },
    plan: {
      theme: "Focused Execution with Docs-First Launches",
      goals: [
        {
          goal: "Keep 2-epic WIP limit and 2-week cooldowns across all quarters",
          justifyingFinding: "WIP Limits Directly Eliminate Outages (Q1: 3 outages -> Q2: 0 outages, morale 8.5/10)",
          twoWeekStep: "Audit current active epics and park anything beyond 2.",
          quarterlyMilestone: "Q1: 0 production outages and morale ≥ 8.0/10.",
          capacityCheck: "Protects No-Meeting Wednesdays established in May.",
          risk: "Urgent stakeholder requests expanding WIP.",
          mitigation: "Require swapping an active epic before adding a new one.",
        },
        {
          goal: "Enforce docs-ready gate before every beta launch",
          justifyingFinding: "Shipping Beta Features Ahead of Documentation (Q4 tickets rose 35%)",
          twoWeekStep: "Update AI search beta docs to clear Q4 ticket backlog.",
          quarterlyMilestone: "Q1: Bring support ticket volume back to pre-Q4 baseline.",
          capacityCheck: "Allocate 15% of each epic's cooldown to docs.",
          risk: "Docs treated as post-launch afterthought.",
          mitigation: "Block feature flag >10% rollout until docs PR merges.",
        },
        {
          goal: "Standardize quarterly retros even during hiring surges",
          justifyingFinding: "Q3 Retro gap (0 formal retro notes during onboarding of 2 engineers)",
          twoWeekStep: "Schedule 30-min Q1 retro on team calendar now.",
          quarterlyMilestone: "Q1–Q4: 4/4 formal retros logged.",
          capacityCheck: "Lightweight 30-min async + live format.",
          risk: "Skipping retro when onboarding new hires.",
          mitigation: "Pair new hires with retro facilitator.",
        },
      ],
    },
    stories: {
      personal: `# 2027 Team Year in Review: Focus Beats Volume

In Q1, shipping 14 features across too many parallel priorities led to 3 production outages and 6/10 morale. Our February scope reset—cutting 4 stalled initiatives—set up Q2's shift: a 2-epic WIP limit, 2-week cooldowns, and No-Meeting Wednesdays. Outages dropped to 0 and morale rose to 8.5/10.

In Q4, shipping AI search beta to 40% of users drove a 35% spike in support tickets because docs lagged behind—giving us a clear 2027 focus on docs-first launches.`,
      team: `# 2027 Engineering & Product Update

Moving from 3 outages in Q1 to 0 outages in Q2 proved that limiting WIP to 2 epics and protecting No-Meeting Wednesdays directly improves reliability and morale (6/10 → 8.5/10).

In Q4, we shipped AI search beta to 40% of users and prioritized docs-first launch gates for Q1 2027.`,
      linkedin: `In Q1 2027, our team shipped 14 features—and had 3 production outages (morale: 6/10).
In Q2, we cut WIP to 2 epics, added 2-week cooldowns, and launched No-Meeting Wednesdays.
Result: 0 outages and 8.5/10 morale.

Focus beats volume every time.`,
    },
  },
};

/**
 * Detect whether the current sources match the built-in solo or team sample.
 * @param {Array<{ title: string }>} sources
 * @returns {"solo" | "team" | null}
 */
export function detectSampleKey(sources) {
  const titles = new Set((sources || []).map((s) => s.title));
  if (titles.has("2027-journal-highlights.md") || titles.has("expenses-and-habits.csv")) {
    return "solo";
  }
  if (titles.has("q1-q4-team-retro.md") || titles.has("team-calendar-sample.ics")) {
    return "team";
  }
  return null;
}

/**
 * Build a safe Demo Mode fallback response for custom (non-sample) sources.
 * Never fabricates citations; uses actual source titles.
 */
export function buildGenericDemoAnalysis(sources) {
  const firstSource = sources[0]?.title || "Uploaded Source";
  return {
    overallSummary:
      "Demo Mode is active (live AI proxy is unavailable or unconfigured). Showing a structural preview grounded in your loaded sources.",
    evidenceGaps: [
      "Live Gemini analysis is not connected; connect /api/gemini or provide a Gemini API key to run full semantic synthesis on custom files.",
    ],
    patterns: [
      {
        id: "p1",
        title: "Loaded Source Ready for Live Analysis",
        insight: `Your source "${firstSource}" (${sources[0]?.charCount || 0} chars) is parsed and ready for full Gemini analysis once live mode is available.`,
        confidence: "thin",
        evidence: [
          {
            source: firstSource,
            quote: (sources[0]?.rawText || "").split(/\r?\n/)[0]?.slice(0, 100) || "",
          },
        ],
      },
    ],
    turningPoints: [],
    blindSpots: [],
  };
}
