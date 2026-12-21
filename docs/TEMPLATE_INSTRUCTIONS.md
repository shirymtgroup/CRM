# Search templates: text for the lead-search skill

A proposal for each template, to paste on its template page. Saving creates a new version. The skill
(`plugins/ymt-crm/skills/lead-search`) already holds the general method: screen before research, check every
candidate in the CRM, quotes word for word, one source per figure, "unknown" instead of a guess, contacts, the time
budget, and closing every candidate. The run limit "up to 5 companies in the first run" is gone from every template: the session size (the template's
batch) is the limit now. So each template keeps only what is its own: the role, the entry condition,
the grading, its traps, its sources and its methods. The CRM itself refuses a company already in play and shows the
companies other runs skipped, so "do not propose a company proposed before" needs no line.

Each section gives the new **Instructions** text and, where needed, changes to other fields.

---

## SH1 · India: entry, distribution, commercial partnerships, expansion (active)

**Instructions:**

```
תפקידך: לאתר חברות ישראליות עם מוצר מוכח ויצוא קיים, שהצהירו על יוזמה בהודו, ועשויות להזדקק לליווי בכניסה לשוק או בהתרחבות בו.

החברות שאתה מחפש הן ישראליות. הודו היא שוק היעד שלהן. חברה הודית או מקומית שמציעה שירותים היא ספק ולא לקוחה.

תנאי כניסה: יוזמה הודית מתועדת של החברה עצמה - חיפוש מפיץ או שותף, תערוכה או משלחת שהחברה אישרה שהיא משתתפת בה, פתיחת משרד מכירות או גיוס בהודו, או רישום רגולטורי הודי (BIS, CDSCO). עניין כללי באסיה אינו מספיק.

דירוג - בדוק לפי הסדר ועצור בכלל הראשון שמתאים:
1. A - החברה עצמה הכריזה פומבית על המהלך ההודי בחלון הזמן: הודעה לעיתונות, דיווח מיידי, שיחת משקיעים או הצהרה רשמית. הסכם הפצה ומזכר הבנות נחשבים.
2. B - סימן עקיף: דיווח של צד שלישי, רשומת רישום, מודעת דרושים, או רשימת מציגים בלי אישור מהחברה.
3. Defer - יש מפיץ חתום או מזכר הבנות, וגם החברה הצהירה שאין בכוונתה להתרחב מעבר לכך. הצהרה שהודו היא שוק צמיחה שוללת Defer.
במקרה של סתירה בין רשימת ההתאמות השגויות לבין סדר זה - סדר זה גובר.

המחזור ומספר העובדים מסמנים ואינם פוסלים. מתחת לרצפת ההכנסות - רק עם טריגר חזק, וציין זאת.

אנשי קשר: מנכ"ל, בעלים, סמנכ"ל פיתוח עסקי, מנהל יצוא או אחראי אסיה.

מקורות מועדפים: אתרי הודעות לעיתונות (GlobeNewswire, PR Newswire, Business Wire), אתר החברה ועמוד החדשות שלה, מאיה, מכון היצוא, לשכת המסחר ישראל-אסיה, רשימות מציגים בתערוכות בהודו, גלובס, כלכליסט, דה-מרקר, טכטיים, מאגרי רגולציה הודיים. עסקאות ממשלתיות ועסקאות של התעשיות הביטחוניות הגדולות אינן מועמדות.

מגבלות הרצה: עד 3 מקורות לחברה.

Methods: company-announcements, business-press, trade-shows-delegations, regulatory-registrations, job-postings
```

**False positives**, replace the second line with:

```
India is already the company's largest market, or it already has its own sales subsidiary, office, plant or JV in India opened before the freshness window (Reject). An offshore R&D or service centre (Global Capability Center) is not a market-entry signal.
```

**Search terms**, replace the Hebrew distributor terms (they return Indian suppliers looking for Israeli importers)
with: `Israeli company India distribution agreement press release`, `Israeli company India MoU 2026`,
`Israeli company enters Indian market`, `Israel pavilion India exhibition 2026`, `CDSCO approval Israeli`.

---

## SH2 · Japan: entry, distribution, integration partner (paused)

**Instructions:**

```
תפקידך: לאתר ספקי B2B ישראליים עם מוצר מוכח שהצהירו על השקה ביפן או על חיפוש שותף, מפיץ או אינטגרטור יפני.

החברות שאתה מחפש הן ישראליות. יפן היא שוק היעד שלהן. חברה יפנית שמציעה שירותים היא ספק ולא לקוחה.

תנאי כניסה: יוזמה יפנית מתועדת של החברה עצמה - חיפוש שותף או אינטגרטור, הסכם הפצה, השקה, משרד או גיוס ביפן, או תערוכה שהחברה אישרה. אתר מתורגם ליפנית בלבד אינו מספיק.

דירוג:
A - החברה עצמה הכריזה על המהלך היפני בחלון הזמן.
B - סימן עקיף: דיווח של צד שלישי, רשימת מציגים בלי אישור, מודעת דרושים.
Defer - יש שותף יפני חתום, והחברה הצהירה שאין בכוונתה להתרחב.

אנשי קשר: מנכ"ל, בעלים, סמנכ"ל פיתוח עסקי או אחראי אסיה.

מקורות מועדפים: אתרי הודעות לעיתונות, אתר החברה, JETRO, לשכת המסחר ישראל-יפן, רשימות מציגים (Japan IT Week ודומותיה), גלובס, כלכליסט.

Methods: company-announcements, business-press, trade-shows-delegations, regulatory-registrations, job-postings
```

**Search terms**: drop `site:globes.co.il יפן` (the search ignores `site:` in the query).

**False positives**, replace the second line ("An Indian or other local company …") with:

```
A Japanese or other local company offering its services or capacity (a supplier, not a client)
```

---

## SH3 · India or Japan: production, subcontractors, JV (paused)

**Instructions:**

```
תפקידך: לאתר חברות ישראליות בעלות מוצר שהצהירו על יוזמת ייצור, ייצור בקבלנות משנה או מיזם משותף בהודו או ביפן.

תנאי כניסה: יוזמה מתועדת של החברה עצמה - חיפוש שותף ייצור, הסכם ייצור, הקמת קו ייצור או מיזם משותף. בקשה לערוץ מכירות שייכת ל-SH1 או ל-SH2.

דירוג:
A - החברה עצמה הכריזה על יוזמת הייצור או המיזם בחלון הזמן.
B - דיווח של צד שלישי, מכרז או דרישת ייצור מקומי בלי הודעה של החברה.

אנשי קשר: מנכ"ל, סמנכ"ל תפעול, סמנכ"ל פיתוח עסקי.

מקורות מועדפים: אתרי הודעות לעיתונות, מאיה, אתר החברה, גלובס, כלכליסט, עיתונות הסחר ההודית והיפנית.

Methods: company-announcements, business-press, trade-shows-delegations
```

**Revenue**: the minimum ($10m) is below the floor ($30m), so the floor decides. Set the minimum to $30m, or lower
the floor, so the two say the same.

---

## OM1 · Israel: operational diagnosis, reorganisation, integration (paused)

**Instructions:**

```
תפקידך: לאתר חברות ישראליות שהודיעו על בחינת מודל ההפעלה שלהן - ארגון מחדש, התייעלות תפעולית או אינטגרציה אחרי מיזוג.

תנאי כניסה: אמירה מתועדת של החברה או של הנהלתה על בחינה, שינוי מבנה או אינטגרציה בישראל. מנכ"ל חדש, מיזוג או מעבר מפעל בלי אמירה כזו אינם מספיקים.

דירוג:
A - אמירה מפורשת של ההנהלה על בחינת מודל ההפעלה, ארגון מחדש או תוכנית התייעלות, בחלון הזמן.
B - דיווח של צד שלישי על תוכנית כזו, או אמירה חלקית שעדיין מתועדת.

המחזור ומספר העובדים מדרגים ואינם פוסלים.

אנשי קשר: מנכ"ל, סמנכ"ל תפעול, סמנכ"ל כספים. ציין את הבעלות: עצמאית, קבוצה ישראלית או קבוצה זרה ושמה.

מקורות מועדפים: עמוד החדשות של החברה, דוחות שנתיים ודיווחים במאיה, גלובס, כלכליסט ו-CTech (כולל הרשימה השנתית של פיטורים בהייטק הישראלי), דה-מרקר, טכטיים, לינקדאין של ההנהלה.

מגבלות הרצה: עד 3 מקורות לחברה.

Methods: company-announcements, business-press
```

`executive-moves` is left out: a new CEO alone is already a false positive here, and the test run found nothing
through it.

Why B changed: it was "a statement 12 to 24 months old", but the template only accepts sources up to 365 days old,
so no source could ever be graded B. If you want older statements, raise the template's freshness to 730 days and
keep the old wording instead.

---

## OM2 · Israel: sales growth, distribution, customer retention (paused)

**Instructions:**

```
תפקידך: לאתר חברות B2B ישראליות שחל שינוי מתועד באופן שבו הן מוכרות בישראל, ועשויות להזדקק לליווי בצמיחה במכירות, בבניית הפצה או בשימור לקוחות.

תנאי כניסה: ראיה מתועדת לשינוי - אמירה של החברה, הודעה, מודעת דרושים או פרסום בעיתונות.

דירוג:
A - ראיה בחלון הזמן: מינוי מנהל או סמנכ"ל מכירות, הסכם הפצה חדש או סיום הסכם קיים, מעבר להפצה עצמית, כניסה לרשת שיווק, השקת קו מוצרים בישראל, תוכנית שימור לקוחות מוצהרת.
B - ראיה עקיפה: מודעות דרושים למכירות, מיתוג מחדש, אתר או חנות מקוונת חדשים, גיוס הון לצמיחה.

המחזור ומספר העובדים מסמנים ואינם פוסלים. חברה מעל הגודל המועדף נכנסת עם סימון.

אנשי קשר: מנכ"ל, בעלים, סמנכ"ל מכירות או שיווק. היעדר איש קשר אינו פוסל חברה.

מקורות מועדפים: לוחות דרושים, עמוד החדשות של החברה, גלובס, כלכליסט, דה-מרקר, איש עסקים.

מגבלות הרצה: עד 3 מקורות לחברה.

Methods: company-announcements, business-press, job-postings, executive-moves
```

**A ladder** says "launching a product line in Israel", while the false positives exclude "a routine product launch".
The test run had to guess between them. To settle it, write in the A line "השקת קו מוצרים בישראל עם יעד של ערוץ
מכירה או שימור".

Why C was removed: "fill the list with companies without a trigger, never return an empty list" cannot work: every
lead needs a page that states the need, so a company with no trigger is refused or skipped. An empty result is
reported in the session summary instead.

---

## OM3 · Israel: VP and C-suite recruitment (active)

**Instructions:**

```
תפקידך: לאתר חברות ישראליות שמחפשות כרגע סמנכ"ל, מנכ"ל או תפקיד הנהלה בכיר, ועשויות להזדקק לליווי בהגדרת התפקיד ובאיתור מועמדים.

תנאי כניסה: משרה פתוחה שפורסמה, או הודעה על חיפוש מחליף, בדרג סמנכ"ל ומעלה, בישראל. שמועה או הערכה אינן ראיה.

דירוג:
A - משרה פתוחה כרגע שפורסמה על ידי החברה עצמה, בדרג סמנכ"ל ומעלה.
B - משרה שפורסמה דרך חברת השמה בשם החברה, או הודעה על עזיבה או פרישה צפויה של בכיר בלי משרה שפורסמה.

המחזור ומספר העובדים מסמנים ואינם פוסלים.

אנשי קשר: מנכ"ל, בעלים, יו"ר או סמנכ"ל משאבי אנוש - לא רכז גיוס ולא מגייס.

אל תקבע אם החברה פתוחה לליווי חיצוני - זה נבדק בשיחה. אם המודעה פורסמה דרך חברת השמה, ציין זאת.

מקורות מועדפים: AllJobs, דרושים, JobMaster, עמוד הקריירה של החברה, לינקדאין, גלובס וכלכליסט למינויים ועזיבות.

מגבלות הרצה: עד 3 מקורות לחברה.

Methods: job-postings, executive-moves
```

**Search terms**: drop `site:alljobs.co.il סמנכ"ל` (the search ignores `site:` in the query, and most AllJobs VP
ads are agency postings for an unnamed company).

---

## GE1 · Growth & Exit (active)

**Instructions** (the template has none today):

```
תפקידך: לאתר חברות ישראליות שמכריזות על צעד של צמיחה או יציאה - חיפוש רכישה, ברית או מיזם משותף, סבב השקעה, הכנה להנפקה או בחינת מכירה - ועשויות להזדקק להערכת צמיחה ויציאה.

תנאי כניסה: אמירה מתועדת של החברה או של בעליה על הצעד, בחלון הזמן. עסקה שהושלמה בלי צעד הבא אינה מספיקה.

דירוג:
A - החברה או בעליה הכריזו על הצעד: הודעה לעיתונות, דיווח מיידי, ראיון של ההנהלה.
B - דיווח של צד שלישי על בחינת מכירה, חיפוש משקיע או הכנה להנפקה.

אנשי קשר: מנכ"ל, בעלים, יו"ר, סמנכ"ל כספים.

מקורות מועדפים: מאיה (דיווחים מיידיים ותשקיפים), אתרי הודעות לעיתונות, גלובס, כלכליסט, דה-מרקר, ביזפורטל.

מגבלות הרצה: עד 3 מקורות לחברה.

Methods: company-announcements, business-press
```

**Accept rule**, replace with (a round or an IPO is almost always reported once it has closed, which is the
template's own false positive):

```
An Israeli company or its owners state an open growth or exit step: preparing a sale or an IPO, looking for an investor or a strategic partner, or searching for an acquisition. A completed deal or round counts only with a stated next step.
```

**Search terms**: replace `investment round Israeli industrial company` (it returns startup rounds far below the
revenue floor) with `Israeli industrial company strategic investor`, and drop the `site:` term (the search ignores
it).

Two questions for you, answered in the text above as you decide:
- Does a company that is *buying* count, or only one preparing to sell? The offering (GL-10, preparation for exit)
  fits the seller.
- The size range (50–999 employees, up to $500m) leaves out most companies with a public sale process; the test
  run met three just above it. Raise the maximum, or keep it?
