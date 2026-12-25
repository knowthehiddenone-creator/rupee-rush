Rupee Rush
A board-game style expense tracker for one person. Your monthly limit is the money in the bank, and every expense pays it down. Everything is saved in your own Google Sheet.

Open the app: https://rupee-rush-56il.onrender.com

What it does
Board: 13 categories as coloured tiles that fill up as you spend.
Pay: add an expense with category, sub-category, payment method, date and time.
Proof of saving: shows IN YOUR SHEET ✓ only after the row is found in the sheet.
Warnings: Heads Up at 80% of a limit, Time Out when a limit is passed.
Offline: expenses wait safely on the phone and are sent when you are online.
Months: look at past months. A backdated expense counts in the month of its own date.
Downloads: Excel or CSV for any month.
Installs like an app on Android, iPhone and computers.
First-time setup
Open the app and click Open the guide.
Follow 1. Make the sheet. Use a personal Gmail account.
Keep the token and the web app address that ends in /exec.
In the app, click Connect my sheet, paste both, and click Connect.
Pay 1 rupee with the note TEST. Wait for IN YOUR SHEET ✓, then delete that row in the Expense Log tab.
GitHub and Render are already done, so skip those parts of the guide.

Change limits and categories
Change them in the Google Sheet, not in this code. Open the Spending Limits tab, change the number, then tap In sheet ✓ at the top of the app.

Files
File	What it is
index.html	The page
app.css	Colours, fonts and layout
app.js	Screens and buttons
core.js	Money, date and category rules
store.js	Saving on the phone and sending to the sheet
sw.js	Offline use and updates
xlsx-lite.js	Backup Excel maker
sample.json	Made-up data for "Try with sample data"
manifest.webmanifest	Lets phones install the app
guide.html, guide.css, guide.js	The guide
setup-script.txt	The Google script that the guide copies
make-icons.html	Draws the icons again if they are lost
icon.svg and the .png files	App icons
Do not rename these files. The app looks for these exact names.

Update the app
Change or upload files here and commit.
In sw.js, raise the number in the var VERSION line, or phones keep the old copy.
Render puts it online by itself.
In the app, tap Update now.
Upload files as they are. Pasting code through a chat or notes app can damage it.

Render settings
Setting	Value
Type	Static Site
Branch	main
Root Directory	empty
Build Command	empty
Publish Directory	.
Safety
Never put your token in this repository. It is public.
The token stays in the browser of each device you connect.
If the token leaks or a phone is lost, open the sheet and choose Rupee Rush, then Make a new token.
Your expenses are only in your Google Sheet and on your own devices.
Fonts and outside services
General text uses Times New Roman. Headings use Cinzel Decorative from Google Fonts. Excel download uses SheetJS 0.20.3, with a built-in backup.
