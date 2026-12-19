/**
 * Built-in sample datasets so evaluators can test the entire workflow immediately.
 * Includes intentionally thin-evidence periods and private entries to demonstrate
 * honest uncertainty and deterministic privacy filtering.
 */

export const SAMPLE_DATASETS = {
  solo: [
    {
      title: "2027-journal-highlights.md",
      type: "journal",
      isPrivate: false,
      rawText: `Jan 12: Excited to launch my side SaaS. Working evenings 8pm-11pm after day job. Energy: 8/10.
Feb 18: Still shipping features, zero customer interviews yet. Feeling slightly isolated.
Mar 24: Exhausted. Worked 3 weekends straight fixing auth bugs. Dropped gym completely. Energy: 3/10.
Apr 09: Cut scope in half and talked to 5 real users. First ₹4,000/mo paying customer! Energy: 8/10.
May 15: Joined a weekly founders accountability group. Consistent 4x/week workouts returned.
Jun-Aug: (Only 1 brief note: "Summer travel and family visits, paused side project.")
Sep 14: Returned with fresh energy. Launched v2 onboarding; 12 new paying users in 2 weeks.
Oct 28: Took on two freelance contracts at once to pad savings—immediately missed two gym weeks and felt scattered.
Nov 19: Dropped one freelance contract, automated onboarding emails, slept 7.5h/night again.
Dec 10: Ended year at ₹90,000 MRR. Proud of persistence, worried I still avoid marketing.`,
    },
    {
      title: "expenses-and-habits.csv",
      type: "csv",
      isPrivate: false,
      rawText: `month,category,amount_inr,workouts,deep_work_hours
2027-01,SaaS Tools,3700,14,42
2027-02,SaaS Tools,5000,12,38
2027-03,Takeout & Delivery,35000,2,64
2027-04,User Research Coffee,4500,10,36
2027-05,Gym & Coaching,11500,16,40
2027-09,Marketing Ads,15000,14,44
2027-10,Takeout & Delivery,32000,4,58
2027-11,SaaS Tools,5400,15,41
2027-12,Books & Courses,7500,14,32`,
    },
    {
      title: "private-therapy-and-salary-notes.txt",
      type: "journal",
      isPrivate: true,
      rawText: `Mar 28: Discussed imposter syndrome and fear of leaving ₹24L day job salary.
Oct 30: Panic about credit card bill (₹3,50,000) drove me to overbook freelance work.`,
    },
  ],
  team: [
    {
      title: "q1-q4-team-retro.md",
      type: "retro",
      isPrivate: false,
      rawText: `Q1 Retro: Shipped 14 features, 3 production outages. Team morale: 6/10. Too many parallel priorities.
Q2 Retro: Adopted 2-week cooldowns and cut WIP limit to 2 epics. Outages dropped to 0. Morale: 8.5/10.
Q3 Retro: Missing formal retro notes—only 1 Slack export mentioning "onboarding 2 new engineers took longer than expected".
Q4 Retro: Launched AI search beta to 40% of users. Support tickets rose 35% because docs were outdated.`,
    },
    {
      title: "team-calendar-sample.ics",
      type: "calendar",
      isPrivate: false,
      rawText: `BEGIN:VCALENDAR
BEGIN:VEVENT
DTSTART:20270210T100000Z
SUMMARY:All-Hands Scope Reset
DESCRIPTION:Cut 4 stalled initiatives
END:VEVENT
BEGIN:VEVENT
DTSTART:20270504T140000Z
SUMMARY:No-Meeting Wednesdays Kickoff
DESCRIPTION:Protected maker time
END:VEVENT
BEGIN:VEVENT
DTSTART:20271015T090000Z
SUMMARY:AI Search Beta Launch Review
DESCRIPTION:Docs still pending
END:VEVENT
END:VCALENDAR`,
    },
    {
      title: "hr-comp-review-private.txt",
      type: "retro",
      isPrivate: true,
      rawText: `Confidential: Engineer B requested transfer due to Q1 on-call burnout; resolved with Q2 rotation change.`,
    },
  ],
};
