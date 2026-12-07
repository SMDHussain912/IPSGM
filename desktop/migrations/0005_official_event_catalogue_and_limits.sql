-- Official 29th IPSGM 2026-27 event catalogue and institution participation limits.
ALTER TABLE events ADD COLUMN chest_short_code TEXT;

CREATE TABLE event_participation_limits (
    event_id INTEGER PRIMARY KEY REFERENCES events(id) ON DELETE RESTRICT,
    max_on_field INTEGER NOT NULL CHECK (max_on_field > 0),
    max_substitutes INTEGER NOT NULL DEFAULT 0 CHECK (max_substitutes >= 0),
    source_page INTEGER NOT NULL DEFAULT 8
);

CREATE TABLE college_category_limits (
    id INTEGER PRIMARY KEY,
    sport_type TEXT NOT NULL CHECK (sport_type IN ('athletics', 'games')),
    gender_category TEXT NOT NULL CHECK (gender_category IN ('Male', 'Female')),
    event_group TEXT NOT NULL CHECK (event_group IN ('INDIVIDUAL', 'RELAY')),
    max_total INTEGER NOT NULL CHECK (max_total > 0),
    source_page INTEGER NOT NULL DEFAULT 8,
    UNIQUE (sport_type, gender_category, event_group)
);

INSERT INTO events (event_code,event_name,sport_type,event_type,gender_category,chest_short_code) VALUES
('ath-b-100m','100 Metres','athletics','track','Male','100m'),
('ath-b-200m','200 Metres','athletics','track','Male','200m'),
('ath-b-400m','400 Metres','athletics','track','Male','400m'),
('ath-b-800m','800 Metres','athletics','track','Male','800m'),
('ath-b-1500m','1500 Metres','athletics','track','Male','1500m'),
('ath-b-100x4','100m × 4 Relay','athletics','track','Male','100x4'),
('ath-b-400x4','400m × 4 Relay','athletics','track','Male','400x4'),
('ath-b-high-jump','High Jump','athletics','field','Male','high-jump'),
('ath-b-long-jump','Long Jump','athletics','field','Male','long-jump'),
('ath-b-triple-jump','Triple Jump','athletics','field','Male','triple-jump'),
('ath-b-shot-put','Shot Put','athletics','field','Male','shot-put'),
('ath-b-discus','Discus','athletics','field','Male','discus'),
('ath-b-javelin','Javelin','athletics','field','Male','javelin'),
('ath-g-100m','100 Metres','athletics','track','Female','100m'),
('ath-g-200m','200 Metres','athletics','track','Female','200m'),
('ath-g-400m','400 Metres','athletics','track','Female','400m'),
('ath-g-800m','800 Metres','athletics','track','Female','800m'),
('ath-g-100x4','100m × 4 Relay','athletics','track','Female','100x4'),
('ath-g-high-jump','High Jump','athletics','field','Female','high-jump'),
('ath-g-long-jump','Long Jump','athletics','field','Female','long-jump'),
('ath-g-triple-jump','Triple Jump','athletics','field','Female','triple-jump'),
('ath-g-shot-put','Shot Put','athletics','field','Female','shot-put'),
('ath-g-discus','Discus','athletics','field','Female','discus'),
('game-b-chess','Chess','games',NULL,'Male','chess'),
('game-b-volleyball','Volleyball','games',NULL,'Male','volleyball'),
('game-b-kabaddi','Kabaddi','games',NULL,'Male','kbd'),
('game-b-table-tennis','Table Tennis (Singles & Doubles)','games',NULL,'Male','tt'),
('game-b-badminton','Badminton (Singles & Doubles)','games',NULL,'Male','badminton'),
('game-b-ball-badminton','Ball Badminton','games',NULL,'Male','ball-badminton'),
('game-b-kho-kho','Kho-Kho','games',NULL,'Male','kho-kho'),
('game-b-cricket','Cricket','games',NULL,'Male','cricket'),
('game-g-chess','Chess','games',NULL,'Female','chess'),
('game-g-volleyball','Volleyball','games',NULL,'Female','volleyball'),
('game-g-kabaddi','Kabaddi','games',NULL,'Female','kbd'),
('game-g-table-tennis','Table Tennis (Singles & Doubles)','games',NULL,'Female','tt'),
('game-g-badminton','Badminton (Singles & Doubles)','games',NULL,'Female','badminton');

-- Athletics: individual event limits and relay team size, per institution.
INSERT INTO event_participation_limits (event_id,max_on_field,max_substitutes)
SELECT id, CASE WHEN event_code LIKE '%100x4' OR event_code LIKE '%400x4' THEN 4 ELSE 2 END, 0
FROM events WHERE sport_type='athletics';

-- Games: per-gender team/player counts from the event-wise table on PDF page 8.
INSERT INTO event_participation_limits (event_id,max_on_field,max_substitutes)
SELECT id,
    CASE
      WHEN event_code LIKE '%chess' THEN 1
      WHEN event_code LIKE '%volleyball' THEN 6
      WHEN event_code LIKE '%kabaddi' THEN 7
      WHEN event_code LIKE '%table-tennis' THEN 3
      WHEN event_code LIKE '%badminton' THEN 3
      WHEN event_code LIKE '%ball-badminton' THEN 5
      WHEN event_code LIKE '%kho-kho' THEN 9
      WHEN event_code LIKE '%cricket' THEN 11
    END,
    CASE
      WHEN event_code LIKE '%volleyball' THEN 6
      WHEN event_code LIKE '%kabaddi' THEN 5
      WHEN event_code LIKE '%table-tennis' THEN 0
      WHEN event_code LIKE '%badminton' THEN 0
      WHEN event_code LIKE '%ball-badminton' THEN 5
      WHEN event_code LIKE '%kho-kho' THEN 3
      WHEN event_code LIKE '%cricket' THEN 4
      ELSE 0
    END
FROM events WHERE sport_type='games';

INSERT INTO college_category_limits (sport_type,gender_category,event_group,max_total,source_page)
VALUES ('athletics','Male','INDIVIDUAL',22,8),('athletics','Male','RELAY',8,8),
       ('athletics','Female','INDIVIDUAL',18,8),('athletics','Female','RELAY',4,8);
