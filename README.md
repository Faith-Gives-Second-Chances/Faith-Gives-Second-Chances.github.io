# Faith Gives Second Chances

Public website for Faith Gives Second Chances (F2C), a Christian discipleship ministry in Ashland, Ohio.

Live site: https://faith-gives-second-chances.github.io/

This site stays on GitHub Pages. Member passwords are **not** stored in these files.

## Member login setup

GitHub Pages can only publish files. It cannot keep passwords safe. Member accounts are handled by **Supabase**, a free hosted sign-in service. The website talks to Supabase from the visitor’s browser.

### What is public, and what is private

- The Project URL and **publishable** key in `assets/auth-config.js` are public on purpose. They only name the project.
- **Never** paste a secret key (`sb_secret_...`) or a `service_role` key into this website, GitHub, email, or chat.
- Anything in this GitHub repository is public, including `members.html`.
- The members page is only a shell. The welcome heading and members notes are stored in Supabase. Supabase gives those notes only to a signed-in member.
- The login check in the browser sends logged-out visitors to the Login page. The real lock is the Supabase security rule, not hidden HTML.
- Anyone who can register can then read the members notes. If you later want only approved people, turn off new sign-ups in Supabase after your members have accounts.

### New pages

| Page | Address |
| --- | --- |
| Register | https://faith-gives-second-chances.github.io/register.html |
| Login | https://faith-gives-second-chances.github.io/login.html |
| Forgot password | https://faith-gives-second-chances.github.io/forgot-password.html |
| Choose a new password | https://faith-gives-second-chances.github.io/reset-password.html |
| Members | https://faith-gives-second-chances.github.io/members.html |

Logged-out visitors who open the Members page are sent to Login. After a successful login, members go to the Members page.

### Step-by-step setup for Raymond

You do not need to write code. You will create a free Supabase account, paste two public values, whitelist the website address, and run one setup script.

1. **Create a free Supabase account**
   - Go to https://supabase.com/dashboard
   - Sign up with your email, or continue with GitHub.
   - Create a new project.
   - Name it something like `F2C Members`.
   - Choose a database password and save it somewhere private. That password is for the Supabase database, not for the website.
   - Pick the free plan. Wait until the project finishes starting.

2. **Turn on email login**
   - In the left menu, open **Authentication**.
   - Open **Providers** or **Sign In / Providers**.
   - Make sure **Email** is enabled.
   - Leave **Confirm email** on if you want new members to click a link in their email before they can log in. That is the safer choice.

3. **Whitelist the website addresses**
   - In **Authentication**, open **URL Configuration**.
   - Set **Site URL** to:
     `https://faith-gives-second-chances.github.io/`
   - Under **Redirect URLs**, add each of these:
     - `https://faith-gives-second-chances.github.io/**`
     - `https://faith-gives-second-chances.github.io/members.html`
     - `https://faith-gives-second-chances.github.io/reset-password.html`
     - `https://faith-gives-second-chances.github.io/login.html`
   - If you also test on your own computer, add:
     - `http://localhost:8000/**`
   - Save.

4. **Create the members notes table**
   - In the left menu, open **SQL Editor**.
   - Open the file `supabase/members-content.sql` from this website’s GitHub files.
   - Copy all of it, paste it into the SQL Editor, and click **Run**.
   - This creates one members note that only signed-in members can read.

5. **Paste the two public values into the website**
   - In Supabase, click **Connect**, or open **Settings → API Keys**.
   - Copy the **Project URL**. It looks like `https://abcdefgh.supabase.co`.
   - Copy the **publishable** key. It starts with `sb_publishable_`. If you only see an older **anon** key that starts with `eyJ`, that one also works.
   - Do **not** copy the secret key.
   - On GitHub, open `assets/auth-config.js`.
   - Replace `YOUR_SUPABASE_URL` with the Project URL.
   - Replace `YOUR_SUPABASE_PUBLISHABLE_KEY` with the publishable key.
   - Keep the quotation marks.
   - Save the file on the `main` branch, or merge the pull request that contains your paste.
   - Wait a minute for GitHub Pages to update.

6. **Try it**
   - Open https://faith-gives-second-chances.github.io/register.html
   - Create an account with your email and a password of at least 8 characters.
   - If Confirm email is on, open the email from Supabase and click the link.
   - Log in at https://faith-gives-second-chances.github.io/login.html
   - You should land on the Members page and see the welcome note.
   - Use **Logout** when you are done.
   - Open the Members page again while logged out. You should be sent to Login.

### How to change the members welcome note later

1. Open your Supabase project.
2. Open **Table Editor**.
3. Open the `members_content` table.
4. Edit the `heading` and `body` cells in the one row.
5. Leave a blank line between paragraphs in `body`.
6. Save. Signed-in members will see the new text the next time they open the Members page.

Do not put private members notes into `members.html`. That file is public.

### If something does not work

- If Login says member login is not connected yet, the two values in `assets/auth-config.js` are still the placeholders, or the quotation marks were removed.
- If the confirmation or reset email opens the wrong page, check Site URL and Redirect URLs.
- If the Members page says the notes could not be loaded, run `supabase/members-content.sql` again.
- Check spam for Supabase emails.
- Free Supabase projects can pause after a long idle period. Open the Supabase dashboard and resume the project if login suddenly stops.
