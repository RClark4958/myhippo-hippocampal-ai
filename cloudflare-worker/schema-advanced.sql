-- Advanced schema for comprehensive conversation indexing

-- Enhanced catalog with conversation type and insights
CREATE TABLE IF NOT EXISTS transcription_catalog (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL UNIQUE,
  audio_key TEXT NOT NULL,
  full_text TEXT, -- First 5000 chars
  conversation_type TEXT, -- meeting, medical, personal_note, etc.
  participants_count INTEGER DEFAULT 1,
  entities TEXT, -- JSON summary of all entities
  topics TEXT, -- JSON array of main topics
  chunk_count INTEGER,
  duration_seconds REAL,
  word_count INTEGER,
  metadata_json TEXT, -- Complete extracted metadata
  insights_json TEXT, -- All insights and analysis
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

CREATE INDEX idx_catalog_type ON transcription_catalog(conversation_type);
CREATE INDEX idx_catalog_date ON transcription_catalog(created_at);

-- Action items tracking
CREATE TABLE IF NOT EXISTS action_items (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  description TEXT NOT NULL,
  owner TEXT,
  deadline TEXT,
  status TEXT DEFAULT 'pending', -- pending, completed, cancelled
  completed_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

CREATE INDEX idx_action_items_status ON action_items(status);
CREATE INDEX idx_action_items_owner ON action_items(owner);
CREATE INDEX idx_action_items_deadline ON action_items(deadline);

-- Conversation participants
CREATE TABLE IF NOT EXISTS conversation_participants (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  speaker_id TEXT NOT NULL,
  possible_names TEXT, -- JSON array of possible names
  word_count INTEGER,
  speaking_duration REAL,
  dominance_percentage REAL,
  utterance_count INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

CREATE INDEX idx_participants_job ON conversation_participants(job_id);

-- Medical information (for medical consultations)
CREATE TABLE IF NOT EXISTS medical_records (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL UNIQUE,
  symptoms TEXT, -- JSON array
  diagnosis TEXT, -- JSON array
  medications TEXT, -- JSON array
  treatment_plan TEXT, -- JSON array
  vital_signs TEXT, -- JSON object
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

-- Meeting records
CREATE TABLE IF NOT EXISTS meeting_records (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL UNIQUE,
  meeting_type TEXT, -- standup, planning, review, etc.
  agenda_items TEXT, -- JSON array
  decisions TEXT, -- JSON array
  action_items_count INTEGER,
  attendees TEXT, -- JSON array
  follow_up_date TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

-- Questions and answers tracking
CREATE TABLE IF NOT EXISTS conversation_questions (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT,
  speaker_id TEXT,
  timestamp REAL,
  answered BOOLEAN DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

CREATE INDEX idx_questions_job ON conversation_questions(job_id);
CREATE INDEX idx_questions_answered ON conversation_questions(answered);

-- Sentiment analysis results
CREATE TABLE IF NOT EXISTS sentiment_analysis (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL UNIQUE,
  overall_sentiment TEXT,
  overall_score REAL,
  positive_ratio REAL,
  neutral_ratio REAL,
  negative_ratio REAL,
  most_positive_moment TEXT,
  most_negative_moment TEXT,
  emotional_arc TEXT, -- JSON timeline
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

-- Relationship tracking between entities
CREATE TABLE IF NOT EXISTS entity_relationships (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  entity1_type TEXT,
  entity1_value TEXT,
  entity2_type TEXT,
  entity2_value TEXT,
  relationship_type TEXT,
  context TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

CREATE INDEX idx_relationships_entities ON entity_relationships(entity1_value, entity2_value);

-- Recurring patterns and phrases
CREATE TABLE IF NOT EXISTS conversation_patterns (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  pattern_type TEXT, -- phrase, topic, behavior
  pattern_value TEXT,
  frequency INTEGER,
  context TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

-- Time references and timeline
CREATE TABLE IF NOT EXISTS timeline_events (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  event_type TEXT,
  event_value TEXT,
  referenced_date TEXT,
  position_in_transcript INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

CREATE INDEX idx_timeline_job ON timeline_events(job_id);
CREATE INDEX idx_timeline_date ON timeline_events(referenced_date);

-- Conversation groups (for linking related conversations)
CREATE TABLE IF NOT EXISTS conversation_groups (
  id TEXT PRIMARY KEY,
  group_name TEXT,
  group_type TEXT, -- project, topic, recurring_meeting
  description TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS conversation_group_members (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (group_id) REFERENCES conversation_groups(id),
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

CREATE INDEX idx_group_members ON conversation_group_members(group_id, job_id);

-- Search optimization table
CREATE TABLE IF NOT EXISTS search_index (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  searchable_text TEXT, -- Optimized text for FTS
  keywords TEXT, -- JSON array of keywords
  concepts TEXT, -- JSON array of concepts
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

CREATE INDEX idx_search_job ON search_index(job_id);

-- Daily summaries with more detail
CREATE TABLE IF NOT EXISTS daily_summaries (
  date TEXT PRIMARY KEY,
  total_recordings INTEGER DEFAULT 0,
  total_duration_seconds REAL DEFAULT 0,
  total_words INTEGER DEFAULT 0,
  conversation_types TEXT, -- JSON object with counts
  top_topics TEXT, -- JSON array
  top_people TEXT, -- JSON array
  top_locations TEXT, -- JSON array
  action_items_created INTEGER DEFAULT 0,
  decisions_made INTEGER DEFAULT 0,
  questions_asked INTEGER DEFAULT 0,
  sentiment_summary TEXT, -- JSON object
  ai_summary TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);