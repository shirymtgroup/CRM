/* Sample data for the prototype. Every company and person here is invented. Text pairs are [Hebrew, English]. */
window.STEPS = [
  { id: 'review', label: ['לסקירה', 'To review'], icon: 'file-search' },
  { id: 'approved', label: ['אושרו', 'Approved'], icon: 'check' },
  { id: 'message', label: ['הודעה ראשונה', 'First message'], icon: 'pen-line' },
  { id: 'waiting', label: ['ממתינים לתשובה', 'Waiting for reply'], icon: 'hourglass' },
  { id: 'replied', label: ['ענו', 'Replied'], icon: 'message-square-reply' },
  { id: 'meeting', label: ['פגישה', 'Meeting'], icon: 'calendar-clock' },
  { id: 'quote', label: ['הצעת מחיר', 'Quote'], icon: 'file-text' },
  { id: 'closed', label: ['נסגרו', 'Closed'], icon: 'handshake' },
];
window.CARDS = [
  { id: 1, co: ['אגרוטק נגב', 'Negev AgroTech'], sector: ['אגרו-טק · השקיה מדויקת', 'Agri-tech · precision irrigation'], market: ['הודו', 'India'], step: 'review', you: true, act: ['לאשר או לדחות', 'Approve or reject'], ai: 'file-search', date: ['היום', 'Today'], person: ['—', '—'], last: ['נמצא לפני שעתיים', 'Found 2 hours ago'], score: 86, tier: 'A', days: 0 },
  { id: 2, co: ['מדיסנס', 'MediSense'], sector: ['מכשור רפואי · ניטור מרחוק', 'Medical devices · remote monitoring'], market: ['יפן', 'Japan'], step: 'review', you: true, act: ['לאשר או לדחות', 'Approve or reject'], ai: 'file-search', date: ['היום', 'Today'], person: ['—', '—'], last: ['נמצא אתמול', 'Found yesterday'], score: 78, tier: 'B', days: 1 },
  { id: 3, co: ['נובה פולימרים', 'Nova Polymers'], sector: ['תעשייה · חומרי אריזה', 'Industry · packaging materials'], market: ['וייטנאם', 'Vietnam'], step: 'approved', you: true, act: ['לבחור למי לפנות', 'Choose who to contact'], ai: 'user-plus', date: ['מחר', 'Tomorrow'], person: ['2 הצעות', '2 suggested'], last: ['אושר ב-7.12', 'Approved 7 Dec'], score: 81, tier: 'A', days: 2 },
  { id: 4, co: ['סולאריס אנרגיה', 'Solaris Energy'], sector: ['אנרגיה · אגירה', 'Energy · storage'], market: ['הודו', 'India'], step: 'message', you: true, act: ['לאשר ולשלוח את ההודעה', 'Approve & send the message'], ai: 'send', date: ['היום', 'Today'], person: ['יואב כהן', 'Yoav Cohen'], last: ['טיוטה מהסוכן, אתמול', 'Agent draft, yesterday'], score: 83, tier: 'A', days: 1 },
  { id: 5, co: ['טרה פודס', 'Terra Foods'], sector: ['מזון · חלבון מן הצומח', 'Food · plant protein'], market: ['יפן', 'Japan'], step: 'waiting', you: true, act: ['לשלוח הודעה שנייה', 'Send a second message'], ai: 'reply', date: ['5.12', '5 Dec'], over: true, person: ['דנה שפירא', 'Dana Shapira'], last: ['מייל נשלח ב-28.11', 'Email sent 28 Nov'], score: 74, tier: 'B', days: 11 },
  { id: 6, co: ['אורביט סנסורס', 'Orbit Sensors'], sector: ['טכנולוגיה · חיישנים תעשייתיים', 'Tech · industrial sensors'], market: ['הודו', 'India'], step: 'waiting', you: false, act: ['ממתינים לתשובה', 'Waiting for a reply'], ai: 'hourglass', date: ['14.12', '14 Dec'], person: ['עומר בן דוד', 'Omer Ben-David'], last: ['לינקדאין נשלח ב-7.12', 'LinkedIn sent 7 Dec'], score: 69, tier: 'B', days: 2 },
  { id: 7, co: ['כרמל ביוטק', 'Carmel Biotech'], sector: ['בריאות · אבחון', 'Health · diagnostics'], market: ['סין', 'China'], step: 'waiting', you: false, act: ['ממתינים לתשובה', 'Waiting for a reply'], ai: 'hourglass', date: ['16.12', '16 Dec'], person: ['מיכל רוזן', 'Michal Rosen'], last: ['מייל נשלח ב-9.12', 'Email sent 9 Dec'], score: 71, tier: 'B', days: 0 },
  { id: 8, co: ['גליל דיירי טק', 'Galil DairyTech'], sector: ['אגרו-טק · רפתות', 'Agri-tech · dairy farms'], market: ['הודו', 'India'], step: 'replied', you: true, act: ['לקבוע פגישה', 'Schedule a meeting'], ai: 'calendar-plus', date: ['היום', 'Today'], person: ['איתי גולן', 'Itai Golan'], last: ['ענו ב-8.12', 'Replied 8 Dec'], score: 88, tier: 'A', days: 1 },
  { id: 9, co: ['אקווה פיור מערכות', 'AquaPure Systems'], sector: ['מים · טיהור תעשייתי', 'Water · industrial purification'], market: ['הודו', 'India'], step: 'meeting', you: false, act: ['פגישה ב-11.12, 10:30', 'Meeting on 11 Dec, 10:30'], ai: 'calendar-clock', date: ['11.12', '11 Dec'], person: ['נועה לוי', 'Noa Levi'], last: ['פגישה נקבעה ב-4.12', 'Meeting booked 4 Dec'], score: 91, tier: 'A', days: 5 },
  { id: 10, co: ['דלתא אריזות', 'Delta Packaging'], sector: ['תעשייה · אריזות קירור', 'Industry · cold-chain packaging'], market: ['תאילנד', 'Thailand'], step: 'meeting', you: true, act: ['לסכם את הפגישה', 'Summarize the meeting'], ai: 'notebook-pen', date: ['8.12', '8 Dec'], over: true, person: ['רון אבני', 'Ron Avni'], last: ['פגישה ב-8.12', 'Meeting on 8 Dec'], score: 80, tier: 'A', days: 1 },
  { id: 11, co: ['הדס קוסמטיקה', 'Hadas Cosmetics'], sector: ['צריכה · טיפוח', 'Consumer · skincare'], market: ['יפן', 'Japan'], step: 'quote', you: true, act: ['לסגור את העסקה', 'Close the deal'], ai: 'handshake', date: ['12.12', '12 Dec'], person: ['ליאת פרץ', 'Liat Peretz'], last: ['הצעה נשלחה ב-2.12', 'Quote sent 2 Dec'], score: 77, tier: 'B', days: 7 },
  { id: 12, co: ['סייברליין', 'Cyberline'], sector: ['תוכנה · אבטחת OT', 'Software · OT security'], market: ['יפן', 'Japan'], step: 'closed', you: false, won: true, act: ['נסגר בהצלחה – הפך ללקוח', 'Won – became a client'], ai: 'trophy', date: ['—', '—'], person: ['גיל שחר', 'Gil Shahar'], last: ['נסגר ב-1.12', 'Closed 1 Dec'], score: 84, tier: 'A', days: 8 },
];
window.stepLabel = (id) => T(...window.STEPS.find((s) => s.id === id).label);
window.stepTone = { review: 'info', approved: 'info', message: 'signal', waiting: '', replied: 'success', meeting: 'success', quote: 'success', closed: 'success' };
window.pageShell = (body) => body;
