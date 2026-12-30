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
- The members page is only a shell. Private section notes are stored in Supabase. Supabase gives each section’s notes only to an admin or to a member approved for that section.
- The login check in the browser sends logged-out visitors to the Login page. The real lock is the Supabase security rule, not hidden HTML.
- Anyone may register and log in. A new member starts with no private section access.

### New pages

| Page | Address |
| --- | --- |
| Register | https://faith-gives-second-chances.github.io/register.html |
| Login | https://faith-gives-second-chances.github.io/login.html |
| Forgot password | https://faith-gives-second-chances.github.io/forgot-password.html |
| Choose a new password | https://faith-gives-second-chances.github.io/reset-password.html |
| Members | https://faith-gives-second-chances.github.io/members.html |
| Admin | https://faith-gives-second-chances.github.io/admin.html |

Logged-out visitors who open the Members page are sent to Login. After a successful login, members go to the Members home. The Admin page is only for admins.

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

5. **Public website settings**
   - The Project URL and publishable key for the F2C Members project are already in `assets/auth-config.js`.
   - Those two values are meant to be public. They only name the project.
   - Do **not** paste a secret key into that file.
   - If the project keys ever change, open `assets/auth-config.js`, replace the two values, keep the quotation marks, and save.

6. **Try it**
   - Open https://faith-gives-second-chances.github.io/register.html
   - Create an account with your email and a password of at least 8 characters.
   - If Confirm email is on, open the email from Supabase and click the link.
   - Log in at https://faith-gives-second-chances.github.io/login.html
   - You should land on the Members page and see the welcome note.
   - Use **Logout** when you are done.
   - Open the Members page again while logged out. You should be sent to Login.

### Member approval and private sections

This needs one more SQL file after the first members table is already in place.

**Safe order**

1. Merge the website change first. Until the new SQL is applied, a signed-in person still sees the old welcome page.
2. Then open the Supabase **SQL Editor**, paste all of `supabase/member-sections.sql`, and click **Run**.
3. Refresh the website.

You can also run the SQL first. The current live Members page will keep working for Raymond. After the website change is merged, the new Members home and Admin page will use the new tables.

**What Raymond does on the Admin page**

1. Log in with Raymond’s account.
2. Open https://faith-gives-second-chances.github.io/admin.html
3. Read each person’s registration details next to their requests.
4. Click **Approve**, **Deny**, **Grant**, **Revoke**, or **Approve all**.
5. Read **Who are you and how would you like to be involved?**, then click **Assign role**.
6. After a role is assigned, approve section requests. A role does not make someone an admin.
7. Add a section, or edit a section’s title, content, and which roles can see it.
8. Turn messaging on or off for each member. Each member starts with messaging off until you turn it on. Admins can always message.
9. If a member uploaded a profile photo, you can click **Remove photo**.

Roles include Mentor in level 3 and Family member in level 4.

After a role is assigned, each member sees a profile card on the Members home. They can add an optional photo and a short optional About me. The photo is stored in a private Supabase folder. The website resizes the photo in the browser before saving it, which removes location details from the file. You and that member can see the photo and About me. Other members see them in the messenger only when both people have messaging turned on.

Approved members can message each other from the Members page. The contact list shows only a name and role. The messenger is not for emergencies. Call 911 or 988 in a crisis.

A member cannot approve themselves, and an admin cannot remove their own access from this page. Removing access takes effect the next time that person’s browser asks Supabase for the notes.

If an older account has no finished profile, that person is asked to fill it in the next time they log in. Until an admin assigns a role, a member sees **Waiting for approval** and no private sections.

### How to change a private section later

1. Log in as admin.
2. Open the Admin page.
3. Edit the section title or content.
4. Click **Save section**.

Do not put private members notes into `members.html`. That file is public.

### If something does not work

- If Login says member login is not connected yet, the two values in `assets/auth-config.js` are still the placeholders, or the quotation marks were removed.
- If the confirmation or reset email opens the wrong page, check Site URL and Redirect URLs.
- If the Members page says the notes could not be loaded, run `supabase/members-content.sql` again.
- If the Members home or Admin page cannot load the new lists, run `supabase/member-sections.sql`.
- Check spam for Supabase emails.
- Free Supabase projects can pause after a long idle period. Open the Supabase dashboard and resume the project if login suddenly stops.
