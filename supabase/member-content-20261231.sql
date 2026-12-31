-- Faith Gives Second Chances: replace starter notes in the five member sections
-- Paste this whole file into the Supabase SQL Editor and click Run.
-- Safe to run more than once. Does not contain passwords or secret keys.
-- Updates only the section notes. Titles, ids, and access rules stay the same.
-- Match is by section title.

update public.member_section_content c
set body = v.body,
    updated_at = now()
from public.member_sections s
join (
  values
    (
      'Welcome',
      $welcome$Welcome to Faith Gives Second Chances. I'm Raymond Foster, and I'm glad you're here. I know what it's like to struggle and to need a second chance. Jesus changed my life, and this ministry grew out of the hope He gave me. Your past is part of your testimony, but it does not have to be your identity.

"Therefore if anyone is in Christ, he is a new creation. The old things have passed away. Behold, all things have become new." (2 Corinthians 5:17, WEB)

We're preparing The Way, a 12-month discipleship program for people rebuilding after addiction or incarceration. It's modeled on the way Jesus walked with and taught His disciples. The Way is not open for enrollment yet. Faith activities are voluntary.

Getting started: You can add an optional photo and a short About me to your profile. If a section is not open to you yet, choose Request access and an admin will review your request. Messaging starts turned off, and an admin turns it on for each member.

Respecting one another: Share only what you feel comfortable sharing, and ask before repeating someone else's story. Please don't put medical, legal, or other sensitive personal details in your profile or in the members messenger.

Read my story: https://faith-gives-second-chances.github.io/founder.html

If you have a question, write to faithgivesecondchance@gmail.com.$welcome$
    ),
    (
      'Level 1 Leadership',
      $level1$Welcome to the leadership section. Thank you for helping Faith Gives Second Chances grow. Our motto is Loving God. Serving People. Restoring Hope.

"If I then, the Lord and the Teacher, have washed your feet, you also ought to wash one another's feet." (John 13:14, WEB)

We're preparing The Way as a 12-month program. The proposed plan begins with identity, stability, daily routines, and personal goals. It then moves through recovery habits, relationships, employment, and independent living, and ends with community connection and planning for the transition.

Before we welcome participants, we still need to confirm the program plan and milestones, approve volunteer training, complete a privacy review, and prepare client permission forms. We welcome your suggestions on these steps.

Please keep staff, applicant, volunteer, and member information among the people who need it. Don't put personal staff records or client records in this members area. Questions for Raymond: faithgivesecondchance@gmail.com$level1$
    ),
    (
      'Level 2 Managers',
      $level2$Welcome to the managers section. Thank you for helping our staff and volunteers work together.

Supporting the team: Make sure each new staff member or volunteer knows who to turn to with questions. Help people understand their responsibilities, and bring training needs or concerns to Raymond.

Coordinating care: If a person needs help beyond discipleship, such as clinical treatment, tell Raymond so the person can be connected with a qualified provider. A participant's court, care, work, and education obligations come before the planned program schedule.

Website access: Only an admin assigns roles, approves access to sections, turns on messaging, and assigns helpers to clients and family members. Your manager role doesn't give you admin access. If someone needs different access, message an admin.

Privacy: Share information about a person only with those who need it to help them. Don't post private client records in this members area.

"Bear one another's burdens, and so fulfill the law of Christ." (Galatians 6:2, WEB)$level2$
    ),
    (
      'Level 3 Care Team',
      $level3$Welcome to the care team. Thank you for walking alongside people as they rebuild their lives.

Jesus walked with ordinary people and taught them along the way. We want to do the same: listen first, treat each person with dignity, and help them take the next step. You can read more about that approach in John 21:15-19, where Jesus restores Peter and gives him people to care for.

Respect people's privacy: Don't share another person's story, photos, or personal details without their permission. Don't put private health, legal, or client records in the members area or its messages.

Know when to ask for help: If someone needs counseling, clinical treatment, or another kind of help you can't provide, contact a manager or an admin. Don't pressure anyone to join in prayer or other faith activities.

Messaging: Clients and family members can message only an admin or a helper that an admin has assigned. If you're meant to support a client or family member and can't message them, ask an admin to assign you.

For an emergency, call 911. For a mental health crisis, call or text 988. The members messenger is not for emergencies.$level3$
    ),
    (
      'Level 4 Clients',
      $level4$Welcome. Wherever you're starting from, you're more than the mistakes you've made. I like to say, you've got to have the rain to get the rainbow.

The Way is a 12-month discipleship program we're preparing. The proposed plan covers daily routines and personal goals, Scripture and prayer, relationships and accountability, getting ready for work, and living independently. The Way isn't open for enrollment yet. You choose whether to take part in faith activities.

A first reading, if you'd like: Read Luke 15:11-32, the story of the father who welcomes his son home. What does this story show you about how God welcomes people? What's one small step you'd like to take this week? You can keep your answers to yourself.

For family members: Thank you for the support you bring. This section is shared by clients and family members, and joining it doesn't give anyone access to another person's information. Please respect what your loved one chooses to share.

Getting help: Once an admin turns on your messaging, you can message an admin or a helper assigned to you. If you'd like a helper or can't send a message, email faithgivesecondchance@gmail.com. Keep your own medical, legal, and other sensitive details out of this website.

If you need immediate help, don't wait for a message here. Call 911 in an emergency, or call or text 988 for a mental health crisis.$level4$
    )
) as v(title, body) on v.title = s.title
where c.section_id = s.id;
