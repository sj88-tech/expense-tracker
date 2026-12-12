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
6. In Sterling, go to **⚙ Settings → Google Sheet**, paste the link and tap **Save & test**.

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
| "Taco paid 1,200 dollars" | Income, converted at today's rate |
| "SIP 10,000" / "Bought gold coin 25,000" | Investments |
| "Amazon refund 799" | Lowers your spending |

Say "yesterday", "last Friday" or "on the 5th" to set the date. Whenever you change a bucket on the review screen, the app remembers that word for next time.

## Opening from Siri later
`https://sj88-tech.github.io/expense-tracker/?say=Swiggy 450` opens the review screen with that text already parsed. The Siri Shortcut will use this.

## Updating the app
When an update is published, close the app fully and open it again. It picks up the new version by itself.
