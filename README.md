# Sterling: setup

## 1. Put it on your iPhone
1. Open the app link in **Safari**.
2. Tap **⋯ → Share → Add to Home Screen → Add**.
3. Open it from the home screen icon. It works offline from then on.

Your entries are saved on your phone. The Google Sheet is your live copy and backup.

## 2. Connect your Google Sheet (about 3 minutes, one time only)
1. Make a new blank Google Sheet, for example "Sterling".
2. In the sheet, open **Extensions → Apps Script**.
3. Delete what's there, paste in everything from `google-sheet/Code.gs`, and press **Save**.
4. In the function menu at the top, pick **setup** and press **Run**. Google will ask for permission: choose your account → *Advanced* → *Go to project* → **Allow**. This builds the Log, Dashboard and People tabs and the charts.
5. Click **Deploy → New deployment**, then the ⚙ next to "Select type" → **Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click **Deploy**, then copy the **Web app URL**.
6. In Sterling, go to **⚙ Settings → Sheet & backup**, paste the link and tap **Connect**. The same screen walks you through these steps.

Every entry now syncs on its own. If you're offline, entries wait and sync later.

**Privacy:** "Anyone" means anyone who has this long secret link could add rows to your sheet. They still can't read the sheet. Don't share the link.

## Tabs in the sheet
- **Log:** every entry. Don't rename the columns.
- **Dashboard:** month totals, spend by bucket and sub-bucket, month-by-month trend, and two charts. Type a different month (like `2026-11`) into cell B2 to look back.
- **People:** who owes you and whom you owe.

## How to talk to it
| Say | Becomes |
|---|---|
| "Swiggy 450" | Personal → Food |
| "Uber with mom 300" | Fam Travel → Cab |
| "Uber 230" | Personal → Travel |
| "Wifi bill 999" / "Phone recharge 299" | Household → Internet / Personal → Internet |
| "Mom medicines 1,200" | Mom's Medical |
| "Sent mom 5000" | Family → Mom Allowance |
| "Lent Rahul 2,000" | Loan (not spending) |
| "Got 1,500 back from Rahul" | Repayment (net zero) |
| "Dinner 3000 split with Priya" | ₹1,500 spend + Priya owes you ₹1,500 |
| "Dinner 1200 split with Rahul, cab 300, snacks 150" | The split dinner, plus the cab and the snacks as their own entries |
| "Rahul paid 500 for lunch" | Asks: Not my spending · I owe Rahul · I'll pay my half |
| "Settled with Rahul 500" | Goes the way People shows (if he owes you, he paid you); the card says which way |
| "Northwind paid 1,200 dollars" | Income, converted at today's rate |
| "SIP 10,000" / "Bought gold coin 25,000" | Investments |
| "Amazon refund 799" | Lowers your spending |

Say "yesterday", "last Friday" or "on the 5th" to set the date. Whenever you change a bucket on the review screen, the app remembers that word for next time.

## Scan a bill (optional, needs Gemini)
Connect Gemini in **⚙ Settings → Gemini**. The screen walks you through it in 4 steps. Then tap **Scan bill** on Home and take a photo or pick one. Gemini reads the total, shop and date and picks the bucket. You check it, then save. Photos aren't kept anywhere.

## Home
The top card shows what you've spent this month, with **On track**, **Heading over** or **Over budget** beside it once you've set a monthly budget (from the 5th). Under it: **Earned**, **Owed to you** (only when someone owes you), **Net balance** (earned − spent − invested) and **Invested** (only in a month with investments). The budget line says what used it, for example "₹6,000 spent + ₹37,000 invested · ₹27,000 left of your ₹70,000 budget"; whether investments and family money use up the budget is your choice in the budget's settings. Tap the budget bar to open Stats → Budgets. **Needs you** appears right under the card only when something does: a bill due, each Siri note, a backup, a Google Sheet that's stuck, last month's recap. Tap **✕** (or swipe a card left) to remove it, with Undo, or **Remind me later** (tomorrow, in 3 days or in 7 days). ✕ on a Siri note deletes that note; every new note still shows. A backup or a stuck sheet comes back after 14 days if it's still not done; everything else is off Home for the month. Removing a card never hides the next problem of its kind. With the Google Sheet connected, Home never asks for a backup file; it only speaks up when the sheet hasn't updated. Under **This month**, buckets with a budget show a coloured bar; buckets without one show a grey bar and their share of your spending.

## Monthly limits
Tap any bucket under **This month** on Home to set, change or remove its limit. During the first week of each month a card on Home opens last month's recap.

## Budgets and bills (Stats)
Stats has three tabs: **Spending**, **Budgets** and **Bills**, and it remembers the last one you opened.
- **Budgets** shows what's left of your monthly budget, bills still to come, and "at this rate": where the month is heading if you keep spending like this. Bills and big one-offs (a fifth of the budget or more) count once, not towards your daily pace. Sterling waits until the 5th before reading your pace. Bucket budgets get the same line.
- **Bills** are things you pay again and again (rent, Netflix, an SIP, insurance). Add one with **+ Add a bill**, or just say it: "Netflix 649 every month", "rent 18000 on the 1st of every month", "SIP 5000 har mahine". On the day, Home shows **Log it**; to skip a month, open the bill in Stats → Bills and tap **Skip this month**. Saying a new bill "on the 25th" sets the due day; the payment you're logging is dated today. Choose **Log it for me** only for fixed amounts. Bills travel with your sheet and backups like budgets do.

## Recently deleted
The bin next to Search in Activity keeps what you delete for 7 days (with a count when there's something in it). Tap an entry to **Restore**, **Restore and edit**, or **Delete now**. It syncs with your sheet (a **Recently deleted** tab) and your other phone.

## Exchange rates
Sterling converts other currencies at the day's rate. Type your own rate in **Settings → Money & travel** and it's kept until you clear the box or tap **Use today's rate**. Once your rate is a week old, Home and Settings offer today's rate with one tap.

## Activity: dates and export
Tap the calendar button next to the month to see the last 3 months, this year or dates you pick. **Export** covers exactly what Activity shows, in your home money: a **PDF summary** (totals, spending by bucket, budgets for a single month, your biggest spends, then every entry) or a **spreadsheet** (CSV). Both are made on your phone; nothing is sent anywhere.

## Getting around
Swipe in from the left edge to go back on any screen with a back arrow (not while logging something). The settings gear is on every tab.

## Siri
Say “Hey Siri, Sterling” and what you spent. A shortcut sends your words to your own sheet script, which keeps them unsaved until Sterling syncs; then they open on Speak, sorted, for you to check and save (or wait on Home). Set it up in **Settings → Siri**, which shows the shortcut description to paste into the Shortcuts app.

`https://sj88-tech.github.io/expense-tracker/?say=Swiggy 450` still opens the review screen with that text already read.

## Updating the app
When an update is published, close the app fully and open it again. It picks up the new version by itself.

## Running the tests (for whoever builds the next version)
From the `tests` folder: `node runcases.js`, `node hard.js`, `node sweep.js`, `node gsai.js`, `node gsscan.js` and the rest of the `.js` files. Browser tests need Python with Playwright (`pip install playwright` then `playwright install chromium`). Run each one with `python <name>.py`, for example `python scan.py`.
