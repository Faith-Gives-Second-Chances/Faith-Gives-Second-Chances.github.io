-- Faith Gives Second Chances: restore the starter notes for the five member sections
-- Paste this whole file into the Supabase SQL Editor and click Run only if
-- the December 31, 2026 section notes must be reversed.
-- Safe to run more than once. Restores the starter text from the repo SQL.
-- Titles, ids, and access rules stay the same.

update public.member_section_content c
set body = v.body,
    updated_at = now()
from public.member_sections s
join (
  values
    (
      'Welcome',
      'This is the members area for Faith Gives Second Chances.' || chr(10) || chr(10) ||
      'More content will be added here. Please check back as the ministry grows.'
    ),
    (
      'Level 1 Leadership',
      'Placeholder section: Level 1 Leadership.' || chr(10) || chr(10) ||
      'Private notes for board members and HR will appear here.'
    ),
    (
      'Level 2 Managers',
      'Placeholder section: Level 2 Managers.' || chr(10) || chr(10) ||
      'Private notes for managers will appear here.'
    ),
    (
      'Level 3 Care Team',
      'Placeholder section: Level 3 Care Team.' || chr(10) || chr(10) ||
      'Private notes for case managers, peer support, counselors, staff, volunteers, and mentors will appear here.'
    ),
    (
      'Level 4 Clients',
      'Placeholder section: Level 4 Clients.' || chr(10) || chr(10) ||
      'Private notes for clients and family members will appear here.'
    )
) as v(title, body) on v.title = s.title
where c.section_id = s.id;
