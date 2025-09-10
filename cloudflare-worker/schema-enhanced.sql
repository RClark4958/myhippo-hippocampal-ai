-- Enhanced schema for transcription cataloging and search

-- Main catalog table for transcriptions
CREATE TABLE IF NOT EXISTS transcription_catalog (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL UNIQUE,
  audio_key TEXT NOT NULL,
  full_text TEXT, -- First 5000 chars for preview
  entities TEXT, -- JSON with people, places, organizations
  topics TEXT, -- JSON array of extracted topics
  chunk_count INTEGER,
  duration_seconds REAL,
  word_count INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

CREATE INDEX idx_catalog_job_id ON transcription_catalog(job_id);
CREATE INDEX idx_catalog_created_at ON transcription_catalog(created_at);

-- Topics table for easier topic-based queries
CREATE TABLE IF NOT EXISTS transcription_topics (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

CREATE INDEX idx_topics_job_id ON transcription_topics(job_id);
CREATE INDEX idx_topics_topic ON transcription_topics(topic);

-- Entities table for relationship mapping
CREATE TABLE IF NOT EXISTS transcription_entities (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  entity_type TEXT NOT NULL, -- person, place, organization, date
  entity_value TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES transcription_jobs(id)
);

CREATE INDEX idx_entities_job_id ON transcription_entities(job_id);
CREATE INDEX idx_entities_type ON transcription_entities(entity_type);
CREATE INDEX idx_entities_value ON transcription_entities(entity_value);

-- Conversation sessions for chat interface
CREATE TABLE IF NOT EXISTS conversation_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  title TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Chat messages history
CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  role TEXT NOT NULL, -- user, assistant, system
  content TEXT NOT NULL,
  context_job_ids TEXT, -- JSON array of relevant job IDs
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id) REFERENCES conversation_sessions(id)
);

CREATE INDEX idx_messages_session_id ON chat_messages(session_id);

-- Daily insights aggregation
CREATE TABLE IF NOT EXISTS daily_insights (
  date TEXT PRIMARY KEY,
  total_recordings INTEGER DEFAULT 0,
  total_duration_seconds REAL DEFAULT 0,
  total_words INTEGER DEFAULT 0,
  top_topics TEXT, -- JSON array
  top_people TEXT, -- JSON array
  top_places TEXT, -- JSON array
  summary TEXT, -- AI-generated daily summary
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- User preferences and settings
CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT PRIMARY KEY,
  notification_settings TEXT, -- JSON
  privacy_settings TEXT, -- JSON
  display_preferences TEXT, -- JSON
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);