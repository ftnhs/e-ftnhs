-- Sync public.coordinatorship_units with FTNHS's current 44 official coordinatorships.
-- Existing rows not on the list (ICT, BRIGADA, TREASURY) are preserved untouched.

-- 1. Rename combined existing rows so their UUIDs stay stable when split.
UPDATE public.coordinatorship_units
SET unit_code = 'CLINIC',
    unit_name = 'School Clinic Incharge',
    description = 'School clinic operations, first aid, and learner health monitoring.'
WHERE unit_code = 'CLINIC-WINS';

UPDATE public.coordinatorship_units
SET unit_code = 'LR',
    unit_name = 'LR Coordinator',
    description = 'Learning Resource (LR) management, LRMDS portal, and instructional materials.'
WHERE unit_code = 'LR-LIB';

-- 2. Upsert all 44 current school coordinatorship assignments.
WITH target_units(unit_code, unit_name, description, icon_name, coordinator_name) AS (
  VALUES
    ('LAC',        'LAC Coordinator',                      'Learning Action Cell (LAC) sessions, SLAC planning, and professional learning.',              'GraduationCap',  'Necris Abes'),
    ('SPORTS',     'Sports Coordinator',                   'Sports development, intramurals, athletic meets, and physical fitness programs.',             'Trophy',         'Mae Sheila Lastomen'),
    ('ARAL',       'ARAL Coordinator',                     'Academic Recovery and Accessible Learning (ARAL) program coordination.',                       'BookOpen',       'Florenda Calotes'),
    ('4PS',        '4Ps Coordinator',                      'Pantawid Pamilyang Pilipino Program (4Ps) beneficiary monitoring and compliance.',             'ClipboardCheck', 'Ruthlyn Solis'),
    ('SNED',       'SNED Coordinator',                     'Special Needs Education (SNED) inclusive learning programs and support.',                      'HeartHandshake', 'Fe Joseph'),
    ('GSP',        'GSP Coordinator',                      'Girl Scouts of the Philippines (GSP) troop leadership and scouting activities.',               'Compass',        'Fe Joseph'),
    ('MAPEH',      'MAPEH Coordinator',                    'Music, Arts, Physical Education, and Health department coordination.',                         'Music',          'Nova Fuentes'),
    ('PERF-ARTS',  'Performing Arts Adviser',              'Performing Arts Guild, music, dance, and cultural presentations.',                             'Music',          'Nova Fuentes'),
    ('ARTS',       'Arts Club Adviser',                    'Visual arts club, creative showcases, and school art initiatives.',                            'Palette',        'Famela Rose Malalis'),
    ('CLINIC',     'School Clinic Incharge',               'School clinic operations, first aid, and learner health monitoring.',                          'HeartPulse',     'Reah Ong'),
    ('WINS',       'WinS Coordinator',                     'WASH in Schools (WinS) sanitation, hygiene, and water safety compliance.',                     'Droplets',       'Reah Ong'),
    ('ARH',        'ARH Coordinator',                      'Adolescent Reproductive Health (ARH) education and wellness advocacy.',                        'ShieldAlert',    'Rhel Jan Casiño'),
    ('SCIENCE',    'Science Coordinator',                  'Science department curriculum, laboratories, and academic fairs.',                             'Microscope',     'Reah Ong'),
    ('GUIDANCE',   'School Guidance Designate (SHS)',      'Senior High School guidance, counseling services, and learner support.',                       'HeartHandshake', 'Juliet Lodripas'),
    ('GAD',        'GAD Coordinator',                      'Gender and Development (GAD) mainstreaming, trainings, and advocacy programs.',                'Users',          'Juliet Lodripas'),
    ('JOURNALISM', 'School Paper Adviser',                 'School paper publication, campus journalism, and editorial mentorship.',                     'Newspaper',      'Liza Cruspero'),
    ('LR',         'LR Coordinator',                       'Learning Resource (LR) management, LRMDS portal, and instructional materials.',                'Library',        'Liza Cruspero'),
    ('LIBRARY',    'Library Incharge',                     'School library operations, book circulation, and reading space management.',                   'BookOpen',       'Liza Cruspero'),
    ('CANTEEN',    'Canteen Manager',                      'School canteen operations, food safety, and financial reporting.',                             'Store',          'Mary Jane Baluma'),
    ('FILIPINO',   'Filipino Coordinator',                 'Filipino department curriculum, language programs, and Buwan ng Wika.',                      'BookOpen',       'Mary Jane Baluma'),
    ('DRRM',       'School DRRM Coordinator',              'Disaster Risk Reduction and Management (DRRM) drills, safety audits, and preparedness.',     'ShieldAlert',    'Mary Jane Baluma'),
    ('YES-O',      'YES-O Coordinator',                    'Youth for Environment in Schools Organization (YES-O) initiatives.',                           'Leaf',           'Rhel Jan Casiño'),
    ('BKD',        'BKD Coordinator',                      'Barkada Kontra Droga (BKD) advocacy and preventive drug education.',                           'ShieldCheck',    'Warren Clarito'),
    ('SCOUTING',   'BSP Coordinator',                      'Boy Scouts of the Philippines (BSP) scouting activities and leadership.',                      'Compass',        'Warren Clarito'),
    ('SHS',        'SHS Coordinator',                      'Senior High School (SHS) academic tracks, operations, and coordination.',                      'GraduationCap',  'Dellie Vigonte'),
    ('ENGLISH',    'English Coordinator',                  'English department curriculum, literacy programs, and language contests.',                     'BookOpen',       'Dellie Vigonte'),
    ('CI',         'CI Coordinator',                       'Continuous Improvement (CI) program and school-wide quality projects.',                        'TrendingUp',     'Dellie Vigonte'),
    ('SSLG',       'SSLG Adviser',                         'Supreme Secondary Learner Government (SSLG) student leadership advisership.',                  'Award',          'Wilt Francis Pamaong'),
    ('LFO-SHS',    'Learner Formation Officer SHS',        'Senior High School learner formation, student organizations, and youth programs.',             'Users',          'Wilt Francis Pamaong'),
    ('AP',         'AP Coordinator',                       'Araling Panlipunan (AP) department curriculum and social studies programs.',                   'BookOpen',       'Gerry Cahiles'),
    ('GULAYAN',    'Gulayan sa Paaralan Coordinator',      'Gulayan sa Paaralan Program (GPP) school gardening and food sustainability.',                  'Leaf',           'Gerry Cahiles'),
    ('RESEARCH',   'Research Coordinator',                 'School research, action research mentoring, and innovation committee.',                        'Microscope',     'Maurine Cuario'),
    ('MATH',       'Math Coordinator',                     'Mathematics department curriculum, numeracy programs, and competitions.',                      'Calculator',     'Maurine Cuario'),
    ('JHS',        'JHS Coordinator',                      'Junior High School (JHS) academic operations and grade-level coordination.',                   'GraduationCap',  'Maurine Cuario'),
    ('LFO-JHS',    'Learner Formation Officer JHS',        'Junior High School learner formation, student organizations, and youth programs.',             'Users',          'Ray Albert Albaran'),
    ('VALUES',     'Values Coordinator',                   'Values Education (EsP / GMRC) department curriculum and character formation.',                 'HeartHandshake', 'Ray Albert Albaran'),
    ('SWM',        'Solid Waste Management Coordinator',   'Solid Waste Management (SWM), segregation, and eco-friendly school practices.',                'Recycle',        'Gerard Aranas'),
    ('FEEDING',    'School Feeding Program Coordinator',   'School-Based Feeding Program (SBFP) nutrition monitoring and implementation.',               'Utensils',       'Renalyn Pujadas'),
    ('TLE',        'TLE Coordinator',                      'Technology and Livelihood Education (TLE) department and skills workshops.',                   'Wrench',         'Renalyn Pujadas'),
    ('CAREER-FM',  'Career Advocate (F. Malalis)',         'Career guidance advocacy, SHS track orientation, and pathway planning.',                       'Compass',        'Famela Rose Malalis'),
    ('CAREER-WC',  'Career Advocate (W. Clarito)',         'Career guidance advocacy, SHS track orientation, and pathway planning.',                       'Compass',        'Warren Clarito'),
    ('READING',    'Phil-IRI/Reading Coordinator',         'Phil-IRI reading assessment, literacy interventions, and remediation tracking.',               'BookOpen',       'Florenda Calotes'),
    ('ADM',        'ADM Coordinator',                      'Alternative Delivery Mode (ADM) flexible modular learning coordination.',                      'BookOpen',       'Fe Joseph'),
    ('RCY',        'RCY Coordinator',                      'Red Cross Youth (RCY) volunteerism, first aid training, and humanitarian activities.',         'HeartPulse',     'Reah Ong')
),
resolved AS (
  SELECT
    t.unit_code,
    t.unit_name,
    t.description,
    t.icon_name,
    p.id AS coordinator_id,
    t.coordinator_name
  FROM target_units t
  LEFT JOIN public.profiles p ON p.full_name = t.coordinator_name
)
INSERT INTO public.coordinatorship_units (unit_code, unit_name, description, icon_name, coordinator_id)
SELECT unit_code, unit_name, description, icon_name, coordinator_id
FROM resolved
ON CONFLICT (unit_code) DO UPDATE SET
  unit_name      = EXCLUDED.unit_name,
  description    = EXCLUDED.description,
  icon_name      = EXCLUDED.icon_name,
  coordinator_id = EXCLUDED.coordinator_id;
