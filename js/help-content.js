/* ============================================
   MY LEDGER — USER GUIDE CONTENT
   One source for: the in-app guide, the downloadable HTML,
   and the downloadable Markdown. KEEP THIS IN SYNC when features change:
     1. edit/add a section below
     2. add a line to HELP_CHANGELOG
     3. bump js/version.js
   Section fields: id, icon, title, intro, steps[], examples[{t, d}], tips[]
   ============================================ */

window.HELP_SECTIONS = [
  {
    id: 'start', icon: '🚀', title: 'Getting started',
    intro: 'My Ledger keeps track of where your money is (accounts), where it comes from (income) and where it goes (expenses). Everything is saved on your phone or computer first, so it works without internet.',
    steps: [
      'Open the app and swipe through the welcome screens, then tap Get Started.',
      'Go to More → Accounts → Add Account and create one account for each place you keep money (for example MTN MoMo, your bank, and Cash). Enter what each holds right now as the Starting Balance.',
      'Tap the + button in the middle of the bottom bar to record your first expense or income.',
      'Optional: in Settings, set your name, a default account, and a PIN.'
    ],
    examples: [
      { t: 'First-day setup', d: 'MoMo GH₵ 41.57, GTBank GH₵ 1,200.00, Cash GH₵ 80.00. Your Total Balance on Home becomes GH₵ 1,321.57.' }
    ],
    tips: ['Starting balance can be negative for overdrafts or credit cards (type -500).', 'You can use the app fully offline. Sign in with Google only if you want the same data on more than one device.']
  },
  {
    id: 'home', icon: '🏠', title: 'The Home screen',
    intro: 'Home gives you the big picture at a glance.',
    steps: [
      'Total Balance: all your main accounts added together. Savings accounts, archived accounts and accounts you marked “excluded” are not included. Tap the eye to hide or show it.',
      'Income / Expense chips: what came in and went out this month (or this salary cycle, if you set a month start day). Loans, transfers and balance corrections (“Mismatch Fix”) are not counted as income or spending.',
      'Account cards: tap one for a quick peek (balance, this month’s in/out, latest five transactions). Press and hold to jump straight to all of that account’s transactions.',
      'Pay Later banner: appears when you owe something. Tap it to see what is pending.',
      'Insight card: one helpful observation about your spending that changes daily.',
      'Recent transactions: your last 10 entries. Tap any one to edit or delete.'
    ],
    examples: [{ t: 'Quick peek vs long-press', d: 'Tap “MTN MoMo 1” to glance at it. Hold it for half a second to open Transactions already filtered to MoMo, with a banner showing its balance.' }],
    tips: ['The bell shows reminders: Pay Later items, overdue debts and goals that are almost complete.', 'A balance correction still changes your account balance. It just isn’t treated as money you earned or spent.']
  },
  {
    id: 'accounts', icon: '🏦', title: 'Accounts',
    intro: 'An account is any place that holds money: mobile money, a bank, cash, a susu box.',
    steps: [
      'Add: More → Accounts → Add Account. Pick the type, name, starting balance and colour. For a bank account you can also choose the bank.',
      'Logo: MoMo, GTBank, CalBank and other known providers get a coloured badge automatically. To use the real logo, open the account and tap Upload logo.',
      'Savings: switch “Savings account” on to keep it out of your Total Balance and show it on its own Savings card.',
      'Excluded: switch “Exclude from total” on for accounts you don’t want counted in Total Balance (for example money held for someone else).',
      'Reorder with the ▲ ▼ buttons.',
      'Deleting: an account that nothing uses can be deleted. If transactions, goals, debts or recurring rules use it, the app offers to archive it instead. Archiving hides it and stops its balance counting in your totals, but keeps your history. The message tells you which balance stops counting.',
      'Restore: archived accounts show only a Restore button. If you made a new account with the same name in the meantime, the restored one becomes “Name (2)”.'
    ],
    examples: [
      { t: 'Overdraft', d: 'A bank account that is GH₵ 300 overdrawn: set Starting Balance to -300.' },
      { t: 'Using your own logo', d: 'Edit “CalBank” → Upload logo → pick a square-ish image. It is shrunk automatically and saved with the account.' }
    ],
    tips: ['Account balances are always calculated from your transactions, so they are never “out of sync” with your history.', 'Recurring rules that use an archived account stop running until you restore it or change the rule.']
  },
  {
    id: 'add', icon: '➕', title: 'Adding income and expenses',
    intro: 'Tap the + in the middle of the bottom bar, then choose Expense, Income, Transfer or Pay Later.',
    steps: [
      'Type the amount. The box is selected for you, so just start typing.',
      'Choose the account. New entries use your default account, or the one you used last.',
      'Pick a category. If you leave it empty and the app is very sure from your past entries, it files it for you and offers an Undo.',
      'Optional: description, vendor (tap a chip to reuse a place), the “Need or Want?” slider, date/time, a note.',
      'Optional Fee: for expenses, enter any charge (for example a MoMo fee). It is saved as its own linked entry, so balances are exact.',
      'Have a bank or MoMo text message? Tap “Paste SMS” on a new entry to fill in the numbers for you (see “Pasting a bank or MoMo SMS”).',
      'Tap Save (or press Ctrl+Enter on a computer).'
    ],
    examples: [
      { t: 'Lunch', d: 'Amount 25, MoMo 1, category Food, vendor “Corner Shop”, description “Waakye”. Save.' },
      { t: 'Recurring salary', d: 'Add an income of 3,500, switch on “Recurring”, choose Monthly. It will be added every month automatically.' }
    ],
    tips: [
      'Category suggestions (✨) appear above the category grid as you type a description or vendor. Tap one to use it.',
      'Things you have logged before appear as “🕘 Seen before” chips under the description. Tap one to fill in the description, category and, if those boxes are empty, the usual price and vendor.',
      'Editing keeps the same account, so changing a past entry never moves it to your default account.'
    ]
  },
  {
    id: 'momo', icon: '📲', title: 'Pasting a bank or MoMo SMS',
    intro: 'Save typing: paste the confirmation text from MTN MoMo, GTBank or CalBank and the numbers (amount, fee, date, reference and the right account) are filled in for you. The app never reads names from the message. You type what it was for.',
    steps: [
      'Copy the SMS from your messages app.',
      'Tap + and choose Expense, Income or Transfer, then tap “Paste SMS”. (The row only shows on new entries. You can also long-press the app icon → Paste SMS.)',
      'Tap Paste from clipboard, or long-press in the box and Paste.',
      'Check the preview. The Expense / Income / Transfer switch at the top decides how the message is used. If the message doesn’t fit that choice, the app switches for you or offers a “Switch to …” button.',
      'Tap Continue. Type what you bought and pick a category. Save.'
    ],
    examples: [
      { t: 'A payment', d: '“Payment made for GHS 15.50 to <someone> … Fee charged: GHS0.38 …” becomes an expense of GH₵ 15.50 with a fee of GH₵ 0.38, the date from the message, and the transaction ID in the note. The vendor and description are left for you.' },
      { t: 'Cash Out at an agent', d: 'Pasted on the Transfer tab, it becomes a transfer from your MoMo account to Cash, with the fee filled in.' },
      { t: 'Cash In', d: 'Pasted on the Income tab, it is income. Pasted on the Transfer tab, it is a transfer from Cash to MoMo. You choose which fits.' }
    ],
    tips: [
      'One message at a time.',
      'The app picks the account for the provider. If you have several, it chooses the one whose balance would match the balance in the SMS. If you have no account for that provider yet, it says so.',
      'Some words fill a category for you, but only if you have a category with that name: MTN BUNDLE → Data, MTN AIRTIME → Airtime, interest → “Momo Interest” or “Bank Interest”, and bank or MoMo fee messages → Bank/MoMo Fee.',
      'You get a warning when the same transaction ID was already added, when a fee message belongs to a transfer you already recorded, or when the same transfer looks already recorded.',
      'The preview also tells you whether your balance will match the balance in the message.'
    ]
  },
  {
    id: 'transfers', icon: '⇄', title: 'Transfers and fees',
    intro: 'A transfer moves money between your own accounts. It is not income or spending.',
    steps: [
      '+ → Transfer. Choose From and To accounts and the amount.',
      'Fee (optional): leave it empty if there was none. If you type a fee it is saved as a separate expense linked to the transfer.',
      'Editing a transfer updates its fee. Deleting a transfer also deletes its fee.'
    ],
    examples: [{ t: 'MoMo to bank', d: 'From MoMo, To GTBank, amount 500, fee 5. MoMo drops 505, GTBank rises 500, and “Transfer fee” 5 shows in your expenses.' }],
    tips: ['Setting a transfer as Recurring repeats it, fee included.', 'You can fill a transfer from a bank or MoMo text with Paste SMS.']
  },
  {
    id: 'paylater', icon: '⏰', title: 'Pay Later',
    intro: 'Use Pay Later when you take something now and pay later (credit at a shop). It does not touch any account until you actually pay.',
    steps: [
      '+ → Pay Later. Enter the amount, category, vendor and what it was for.',
      'When you pay: open Pay Later and tap PAY NOW. Choose the account and confirm the amount and date.',
      'Paying several at once: tap Select Multiple, tick the items, tap Pay All.',
      'The payment is saved as a normal expense on the day you paid, and the item shows PAID ✓.',
      'Delete a payment from Transactions and the item goes back to pending. Delete a paid Pay Later item and its payment goes with it.'
    ],
    examples: [{ t: 'Credit at the provision shop', d: 'Add Pay Later GH₵ 120 for “Provisions”. A week later: PAY NOW from Cash. Your Cash drops by 120 that day.' }],
    tips: ['A paid item can’t be edited (that would break its payment). Delete it and re-add if the amount was wrong.', 'Double-tapping Pay Now can never pay the same item twice.', 'In search and in the readable summary, a paid item shows once, as its payment.']
  },
  {
    id: 'debts', icon: '🤝', title: 'Debts and loans',
    intro: 'Track money you lent and money you borrowed. They are linked to your accounts, so your balances are always right.',
    steps: [
      'More → Debts & Loans. Use the tabs: “I Owe” and “Owed to Me”.',
      'Tap + and enter who, the amount, and a due date if there is one.',
      'Choose the account. For money you lend, that account is reduced by the amount. For money you borrow, it increases. Choose “Don’t change any account” to only keep a note.',
      'Leave “Amount Remaining” empty if nothing has been paid yet.',
      'When money comes back (or you pay): tap Record Repayment / Record Payment, enter the amount and the account. The balance moves the other way and the debt goes down.',
      'Got It All ✓ / Mark Paid ✓ fills in the full remaining amount for you.'
    ],
    examples: [
      { t: 'You lend Kwame GH₵ 500', d: 'Owed to Me → + → Kwame, 500, from MoMo. MoMo drops 500.' },
      { t: 'Kwame repays GH₵ 200', d: 'Record Repayment → 200 → into MoMo. MoMo rises 200 and Kwame owes 300.' }
    ],
    tips: [
      'For loans from before you started using the app, choose “Don’t change any account” when you record a repayment, so no real account moves.',
      'A debt that was linked to an account when it was created suggests that same account when you record a payment. If that account is archived, it is shown as “(archived)”.',
      'Loan entries are not counted as income or spending in Stats.',
      'Deleting a repayment restores what is owed. Deleting a loan removes it and its repayments and puts the money back.',
      'Older debts made before this feature stay unlinked and are listed in Data Health.'
    ]
  },
  {
    id: 'transactions', icon: '📋', title: 'The Transactions page',
    intro: 'Everything you have recorded, newest first, grouped by day with a daily total.',
    steps: [
      'Filter by type (All / Income / Expense / Transfer), by account and by period (Today, Week, Month, Year, All, or a Custom range).',
      'Choosing one account also shows a running “Balance after” on each row.',
      'Tap a row for Edit, Pay Now or Delete. Delete shows an Undo for a few seconds.',
      'Long lists load 120 at a time. Tap “Show more” for the rest.'
    ],
    examples: [{ t: 'Custom range', d: 'Period → Custom, pick 1 Dec to 15 Dec, tap Apply.' }],
    tips: ['Tap a category in Statistics to land here already filtered to that category and period.', 'If an entry’s category was deleted, it shows “Unknown category” until you pick a new one.']
  },
  {
    id: 'search', icon: '🔍', title: 'Search',
    intro: 'The magnifier at the top searches descriptions, vendors, people, notes, categories, account names, MoMo transaction IDs and amounts.',
    steps: [
      'Tap the magnifier and start typing.',
      'Type several words to narrow it down. An entry must contain all of them, in any order.',
      'Type a number such as 50 to find amounts that contain it.',
      'Paste a MoMo transaction ID to find that exact entry.',
      'The first 40 results are shown. Tap “Show more” for the next ones.',
      'Tap a result to open it (or press Enter on a keyboard).'
    ],
    examples: [{ t: 'Find everything from one place', d: 'Search “Corner Shop” to see every purchase there. Add “food” to see only the food ones.' }],
    tips: ['A paid Pay Later item shows once, as its payment.']
  },
  {
    id: 'budgets', icon: '🎯', title: 'Budgets',
    intro: 'Set how much you plan to spend, overall and per category, for each month.',
    steps: [
      'More → Budgets. It opens on the month (or salary cycle) that today falls in. Tap Set Monthly Budget for an overall limit.',
      'Tap + Add for a category limit (your own categories are included). Adding a limit for a category that already has one replaces it, and the app tells you so.',
      'Bars turn orange near the limit and red when you go over. Over the limit, the label shows the real percentage, for example “130% used”. The overall card also shows roughly how much you can spend per day for the rest of the month.',
      'To remove the overall budget, open it, clear the amount and tap Save. You get an Undo.',
      'New month, empty budgets? Tap “Copy N budgets from last month”. Anything you have already set this month is kept and not doubled.',
      'Use the arrows to look at other months.'
    ],
    examples: [{ t: 'Daily allowance', d: 'Budget 2,000, spent 1,400 with 10 days left → about GH₵ 60 a day.' }],
    tips: [
      'Only real expenses count. A Pay Later item counts when you pay it, on the day you pay.',
      'Balance corrections (“Mismatch Fix”) are not counted as spending.',
      'If you set a month start day (Settings), budgets follow that cycle. A cycle is named after the month it starts in, and the heading shows the real dates, for example “25 Nov – 24 Dec 2025”.'
    ]
  },
  {
    id: 'goals', icon: '🏁', title: 'Savings goals',
    intro: 'Save towards something specific, with a target and an optional date.',
    steps: [
      'More → Savings Goals → +. Name it, set the target and date, and optionally choose the account where the money is kept.',
      'Add money: tap + Add Money. If the goal has an account, you can also choose “Move it from” another account and a real transfer is recorded.',
      'Take out: use the Take out tab to withdraw (and optionally send the money back to an account).',
      'The card shows progress and, when the date is at least a week away, how much to save per week to finish on time.'
    ],
    examples: [{ t: 'New phone', d: 'Target 3,000 by 30 June, kept in “Savings”. Add 250 from MoMo each month; the app records the transfer for you.' }],
    tips: [
      'A goal that has reached its target still has an “Add or take out money” button, so you can spend from it later.',
      'Transfers made for a goal are ordinary transfers named “Goal: <name>”. They are not tied to the goal, so deleting one in Transactions does not change “saved so far”. Use Take out instead.',
      'If a goal’s account is archived, the card says “(archived)” and the goal keeps the link, but no real money can be moved until you restore the account.'
    ]
  },
  {
    id: 'recurring', icon: '🔄', title: 'Recurring entries',
    intro: 'For things that repeat: salary, rent, subscriptions, regular transfers.',
    steps: [
      'When adding an entry, switch on Recurring and choose how often.',
      'Open More → Recurring to pause, resume or delete a rule.',
      'If you haven’t opened the app for a while, every missed occurrence of an active rule is added the next time you open it, each on its proper date.',
      'Resuming a paused rule does not back-fill the time it was paused. Its next entry is the first date from today onwards, and you are told that missed dates were skipped.'
    ],
    examples: [{ t: 'Rent on the 31st', d: 'A monthly rule created on the 31st uses the last day of shorter months (28/29/30) and goes back to the 31st afterwards.' }],
    tips: [
      'Two devices can’t create duplicates: each occurrence has a fixed ID.',
      'If a rule’s account is deleted or archived, the list shows “Account missing, not running” and the rule waits until you fix it.'
    ]
  },
  {
    id: 'stats', icon: '📊', title: 'Statistics and insights',
    intro: 'Understand your money, not just record it.',
    steps: [
      'Choose Month, Week, Year, All or Custom (pick two dates and tap Apply, start date first). The dates in use are shown under the buttons.',
      'Top cards: income, expenses, net and pending Pay Later.',
      'Highlights: spending vs the previous period, daily average and no-spend days, savings rate, and “On track to spend (rough)”, a rough guess for the end of the chosen period. That guess appears from the third day of a period.',
      '“What stands out”: plain-language findings such as unusual categories, heaviest weekday, needs vs wants and budget status.',
      'Charts: spending by category (tap a slice), income vs expenses with a net line, and balance over time. They adapt to your range: daily, weekly or monthly.',
      'Spending by weekday, Needs vs wants (from the “Need or Want?” slider), Top places, Biggest expenses, and “What you’re owed / owe”.',
      'Tap any category to see the matching transactions.'
    ],
    examples: [{ t: 'Salary-cycle view', d: 'Settings → Month starts on day 25. “Month” now runs 25th to 24th everywhere.' }],
    tips: [
      'While a period is still running, it is compared with the same number of days of the previous one (for example “the first 12 days of last month”), so the comparison is fair.',
      'With more than eight spending categories, the smallest are grouped into a grey “Everything else” slice. Percentages still add up to 100.',
      'Balance corrections (“Mismatch Fix”) are left out of all the spending and income numbers here. The balance-over-time chart still includes them, because they change your balance.',
      'Privacy mode hides balances on Home and in lists. Statistics shows its real numbers, and chart hover details show real amounts.'
    ]
  },
  {
    id: 'smart', icon: '✨', title: 'Smart categories',
    intro: 'The app suggests categories from your own past entries and from a built-in list of common Ghanaian words. It runs entirely on your device: nothing is uploaded and it works offline.',
    steps: [
      'While adding: suggestions appear above the category grid as you type. Tap one to use it.',
      'Seen before: as you type a description, things you have logged before appear as “🕘 Seen before” chips. Tap one to fill in the description and category, plus the usual price and vendor if those boxes are empty.',
      'On save: if you picked nothing and the app is very confident from your history, it files the entry and offers “Undo category”.',
      'Clean up: Settings → Smart categories → Clean up categories. It lists uncategorised entries it can file into your existing categories, and groups leftovers into suggested NEW categories (you can rename them and pick an icon).',
      'Tick or untick what you want, then Apply. You can Undo straight away. Undo leaves alone any entry you edited in the meantime.',
      'Reset learned suggestions starts learning again from today.'
    ],
    examples: [
      { t: 'Finding a new category', d: 'You logged “Susu payment” 8 times under Other. Cleanup proposes a new “Susu Payment” category with an icon and moves those 8 entries.' },
      { t: 'Starter words', d: 'Typing “Voltic” suggests Water and “20GB” suggests Data, from your first day, as long as you have categories with those names.' }
    ],
    tips: [
      'The starter list only ever suggests. It never files an entry by itself, and it skips any category you don’t have.',
      'It copes with common spellings and typos (for example “snaks”, “waagashi”, “yogurt”) and with plurals.',
      'Your own history wins over the starter list once it is confident.',
      'The more consistently you name vendors and descriptions, the better it gets.',
      'Fees, Pay Later entries, transfers and balance corrections are never learned from.'
    ]
  },
  {
    id: 'categories', icon: '🏷️', title: 'Categories, icons and vendors',
    intro: 'Make the lists match your life.',
    steps: [
      'Settings → Manage Categories. Use the Expense / Income tabs.',
      '+ Add, ✏️ to rename or change the icon, ▲▼ to reorder, 🗑️ to delete (with Undo).',
      'Icons: pick from the built-in icon library (search “food”, “bus”, “school”…), or use any emoji from the Emoji tab.',
      'Settings → Manage Vendors lets you rename the places that appear as chips. Renaming updates your old entries too, and a name that is already taken is refused.'
    ],
    examples: [{ t: 'Pick an icon', d: 'Edit “Transport” → Change icon → search “bus”.' }],
    tips: [
      'Other and Bank/MoMo Fee (shown with a 🔒) can’t be deleted, because the app uses them itself.',
      'Deleting a category never deletes entries. They keep their data and show “Unknown category” until you re-categorise them. The delete warning tells you how many entries use it.',
      'Data Health can move entries with an unknown category to Other for you.'
    ]
  },
  {
    id: 'privacy', icon: '🔒', title: 'Privacy and PIN',
    intro: 'Keep prying eyes out.',
    steps: [
      'Privacy mode: Settings → Hide balances hides your balances and amounts on Home, in account cards and in lists. Statistics and Savings Goals still show their numbers, and chart hover details show real amounts, so treat it as protection against a quick glance, not a full lock.',
      'PIN: Settings → PIN lock. It is stored scrambled (hashed) on your device, never in plain text, and is not synced or included in backups.',
      'Too many wrong tries pauses the keypad for a while.',
      'Auto-lock: choose when the app locks after you leave it (immediately, 1, 5 or 15 minutes, or never). The screen contents are also hidden in the app switcher.',
      'Turning the PIN off or changing it asks for your current PIN.',
      'Forgot your PIN? If you have signed in with Google (or this device has synced before), you need an internet connection and verify with Google. The app does not offer to erase a device that is linked to your account. If you have never signed in or you skipped sync, the only way in is to erase this device’s data and restore from a backup.'
    ],
    examples: [],
    tips: ['The PIN is a privacy lock for the app screen. It does not encrypt the data stored on your device.']
  },
  {
    id: 'sync', icon: '☁️', title: 'Sync across devices',
    intro: 'Sign in with Google to keep your phone and computer in step. Skip it and everything stays on this device.',
    steps: [
      'Sign in from the welcome screen or Settings → Sync.',
      'The app always saves locally first, then syncs in the background.',
      'Offline? Keep working. Changes are sent when you’re back online. If the cloud can’t be reached at start-up, the app opens anyway.',
      'Deletes sync correctly: something you delete will not come back from another device.',
      'The first time a device connects to an account, your categories, vendors and lists are merged with what is already there instead of overwriting it.',
      'If you sign in with a different Google account than before on a device, the app asks you to confirm before it uploads anything.',
      'Sync now forces a refresh. Sign out stops syncing but keeps your local data. “Delete cloud copy” erases the cloud data only. Your devices keep their own data.'
    ],
    examples: [{ t: 'Two devices', d: 'Delete a Pay Later item on your phone. Your laptop removes it the next time it syncs, even if it was offline when you deleted it.' }],
    tips: [
      'If two devices edit the same entry, the most recent edit wins.',
      'Keep all your devices on the same version of the app. Update each one when a new version is announced.',
      'A device that stays offline for months can bring back things you deleted since. Open it online now and then.'
    ]
  },
  {
    id: 'backup', icon: '💾', title: 'Backup, restore and export',
    intro: 'Your data is yours.',
    steps: [
      'Backup file: Settings → Backup & Restore → Export Backup File. Keep it somewhere safe. It includes your accounts, transactions, budgets, goals, debts, recurring rules, settings, categories, vendors, your savings and excluded account lists, and your learned usage counts. It does not include your PIN.',
      'Restore: choose the file. It is checked first, a safety copy of your current data is downloaded, then your data is replaced. A bad file changes nothing.',
      'If you are signed in when you restore, the restored data is also uploaded and merged with your cloud copy.',
      'Backups made by the older version of the app don’t contain custom categories. Entries in those categories show “Unknown category” until you add the categories again.',
      'Export (More → Export Data): a readable summary you can download as .txt or copy, a spreadsheet (CSV) that opens correctly in Excel, or the full backup.',
      'The summary is written on your device in plain language: totals, what stands out, categories, accounts, what’s owed and an optional transaction list.',
      'Clear All Data first downloads a backup file. If that backup can’t be made, nothing is deleted.'
    ],
    examples: [],
    tips: [
      'The CSV and the summary use the same date range rules. “All Time” includes everything.',
      'In the CSV, “Counts in spending/income” tells you which rows to add up. Paid Pay Later rows are marked No because their payment row already counts, and balance corrections say “No (adjustment)”.',
      'In the summary’s transaction list, paid Pay Later items appear once, as their payment. Unpaid ones show “…” instead of a minus sign and are tagged [pending].',
      'A custom range that starts after it ends is refused with a message.'
    ]
  },
  {
    id: 'settings', icon: '⚙️', title: 'Settings reference',
    intro: 'Every setting, in the order you will find it.',
    steps: [
      'Your name: shown in the greeting.',
      'PIN lock, Change PIN, Auto-lock: see Privacy.',
      'Hide balances: privacy mode.',
      'Light mode, Show pesewas, Haptic feedback.',
      'Week starts on / Month starts on day: used by This week / This month everywhere.',
      'Default accounts: pre-selected for new expenses and income.',
      'Manage Categories, Vendors, and Which accounts count (savings / excluded).',
      'Smart suggestions on/off, Clean up categories, Reset learned suggestions.',
      'Sync: account, Sync now, Sign out, Delete cloud copy.',
      'Data Health: finds and offers to fix inconsistencies.',
      'Download error log: a text file of technical problems, useful when asking for help.',
      'How to use this app (this guide), About, Check for update, Full Refresh.',
      'Clear All Data: downloads a backup file, then deletes everything on this device.'
    ],
    examples: [], tips: []
  },
  {
    id: 'shortcuts', icon: '⌨️', title: 'Shortcuts and gestures',
    intro: 'Faster ways to do things.',
    steps: [
      'Ctrl/Cmd + Enter: save the open form.',
      'Esc: close the top-most sheet or dialog.',
      'Tap an account card: quick peek. Press and hold: its transactions.',
      'Long-press the app icon (installed app): Add expense, Add income, Paste SMS.',
      'Amount boxes select their contents when tapped, so typing replaces the old value.'
    ],
    examples: [], tips: []
  },
  {
    id: 'help', icon: '🛟', title: 'Troubleshooting',
    intro: 'If something looks wrong.',
    steps: [
      'Not seeing a new version? Settings → Check for update. If a banner says an update is ready, tap Update.',
      'Odd numbers or links between entries: Settings → Data Health → Fix automatically. It checks for things like an unknown category, a zero or invalid amount, a missing or invalid date, a fee that was recorded but whose entry is gone, and the same MoMo transaction ID on more than one entry. Some of these it can fix for you, and the rest are listed so you can fix them by hand.',
      'Something broke? Settings → Download error log and keep the file. It lists technical problems only, and helps whoever is helping you.',
      'Stuck on old files: Settings → Full Refresh (your data is kept). It needs an internet connection.',
      'Sync not working? Make sure you are signed in (Settings → Sync) and online, then tap Sync now.'
    ],
    examples: [], tips: ['Your data lives in this browser’s storage. Clearing site data for the app erases it, so keep backups.']
  }
];

window.HELP_CHANGELOG = [
  { version: '6.1.0', date: '', items: [
    'Sync safety: a device can no longer wipe your other devices’ data, “Delete cloud copy” only removes the cloud copy, switching Google account asks first, and the app opens even if the cloud can’t be reached',
    'Pasting an SMS works on Expense, Income and Transfer, understands GTBank and CalBank messages, uses the date in the message and warns about duplicates. It only reads numbers, never names',
    'Smarter categories: a starter list of common Ghanaian words, typo handling, and “Seen before” chips under the description',
    'Statistics compare a running period with the same number of days of the last one; clearer projection; “Everything else” chart slice',
    'Balance corrections (“Mismatch Fix”) no longer count as income or spending in Home, Statistics, Budgets or exports',
    'Budgets follow your month start day and show real dates; the overall budget can be removed; copy-last-month no longer doubles budgets',
    'Savings goals can still be topped up or drawn from after they are complete; safer with archived accounts',
    'Accounts: used accounts are archived instead of deleted, with a clear note about what stops counting; restoring avoids name clashes',
    'Debts: older loans default to “Don’t change any account” when you record a payment',
    'Search: several words, MoMo IDs, “Show more”, keyboard support, and paid Pay Later items shown once',
    'Export: the CSV and the summary use the same date range, and the preview can’t get stuck',
    'Data Health has more checks; Clear All Data downloads a backup first; Other and Bank/MoMo Fee can’t be deleted',
    'Backups now include vendors, savings and excluded account lists, and usage counts; restoring while signed in merges with the cloud',
    'Guide: the duplicate “How to use” entry under More is gone, sections are easier to jump to while searching, and the text matches the app'
  ]},
  { version: '6.0.0', date: '2026-12-07', items: [
    'Quick-peek sheet on account cards (long-press goes to the account’s transactions); account logos and badges',
    'Loans linked to accounts: lending deducts, repayments add back (and the reverse for borrowing)',
    'Smart categories that learn from your own entries (on-device), with a cleanup tool',
    'Icon library for categories (plus emoji); MoMo SMS import with fee and balance check',
    'Statistics: custom date range, comparisons, daily average, projections, “what stands out”, weekday, needs vs wants, vendors, biggest expenses',
    'Readable summary export (.txt/copy), better CSV, working copy-to-clipboard',
    'Hashed PIN with lock-out and auto-lock; privacy mode hides all amounts',
    'Fixed: deleted items reappearing after sync; Pay Later, transfer-fee and edit-account bugs; debts with blank “remaining”',
    'Faster start, smoother screens, Undo instead of most confirmations, self-hosted fonts and charts for offline use',
    'Error-log download, Data Health check, and this guide'
  ]},
  { version: '5.1', date: '', items: ['Earlier release, before this guide kept a history'] }
];