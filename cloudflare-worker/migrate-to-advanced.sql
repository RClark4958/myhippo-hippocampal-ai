-- Migration script to add missing columns and tables

-- Add missing columns to existing transcription_catalog table
ALTER TABLE transcription_catalog ADD COLUMN conversation_type TEXT;
ALTER TABLE transcription_catalog ADD COLUMN participants_count INTEGER DEFAULT 1;
ALTER TABLE transcription_catalog ADD COLUMN entities TEXT;
ALTER TABLE transcription_catalog ADD COLUMN topics TEXT;
ALTER TABLE transcription_catalog ADD COLUMN chunk_count INTEGER;
ALTER TABLE transcription_catalog ADD COLUMN duration_seconds REAL;
ALTER TABLE transcription_catalog ADD COLUMN word_count INTEGER;
ALTER TABLE transcription_catalog ADD COLUMN metadata_json TEXT;
ALTER TABLE transcription_catalog ADD COLUMN insights_json TEXT;

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_catalog_type ON transcription_catalog(conversation_type);
CREATE INDEX IF NOT EXISTS idx_catalog_date ON transcription_catalog(created_at);

-- Action items tracking
CREATE TABLE IF NOT EXISTS action_items (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  description TEXT NOT NULL,
  owner TEXT,
  deadline TEXT,
  status TEXT DEFAULT 'pending',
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
  possible_names TEXT,
  word_count INTEGER,
  speaking_duration REAL,
  dominance_percentage REAL,
  utterance_count INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

CREATE INDEX idx_participants_job ON conversation_participants(job_id);

-- Medical information
CREATE TABLE IF NOT EXISTS medical_records (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL UNIQUE,
  symptoms TEXT,
  diagnosis TEXT,
  medications TEXT,
  treatment_plan TEXT,
  vital_signs TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

-- Meeting records
CREATE TABLE IF NOT EXISTS meeting_records (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL UNIQUE,
  meeting_type TEXT,
  agenda_items TEXT,
  decisions TEXT,
  action_items_count INTEGER,
  attendees TEXT,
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
  emotional_arc TEXT,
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
  pattern_type TEXT,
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

-- Conversation groups
CREATE TABLE IF NOT EXISTS conversation_groups (
  id TEXT PRIMARY KEY,
  group_name TEXT,
  group_type TEXT,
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
  searchable_text TEXT,
  keywords TEXT,
  concepts TEXT,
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
  conversation_types TEXT,
  top_topics TEXT,
  top_people TEXT,
  top_locations TEXT,
  action_items_created INTEGER DEFAULT 0,
  decisions_made INTEGER DEFAULT 0,
  questions_asked INTEGER DEFAULT 0,
  sentiment_summary TEXT,
  ai_summary TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);