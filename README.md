# MyHippo - Your Personal Memory Augmentation System

Transform your memory into a superpower. MyHippo creates a complete, searchable record of your life by automatically transcribing every conversation, meeting, and thought. Using advanced RAG (Retrieval-Augmented Generation) technology with LLMs, you can query your entire audio history like having perfect recall.

Never forget a commitment, lose an insight, or miss a detail again. Your external brain that makes you more capable and powerful in both work and personal life.

## Core Features

### Memory Augmentation
- 🧠 **RAG-Powered Search**: Query your entire life's conversations using natural language
- 🤖 **LLM Integration**: Built-in OpenAI and Cloudflare AI integration for intelligent analysis
- 💬 **Conversational Interface**: Chat with your memories - ask questions like "What did we discuss about the product roadmap last Tuesday?"
- 🔍 **Semantic Search**: Find conversations by meaning, not just keywords
- 📈 **Pattern Recognition**: Identify trends and insights across all your interactions

### Automatic Transcription Pipeline
- 🎙️ Continuous audio capture and automatic file detection
- ☁️ Cloudflare R2 storage with intelligent lifecycle policies
- 🗣️ Deepgram Nova model with speaker diarization - know who said what
- 📊 Real-time monitoring dashboard to track your memory expansion
- 💰 Cost tracking - typically ~$69/month for 10 hours daily recording
- 🔄 Automatic retry on failures - never miss a memory
- 📁 Chronologically organized storage for easy retrieval
- 🔒 Secure API key authentication
- 🔍 Duplicate detection to avoid redundant processing

## How It Works

### Architecture
```
Audio Recording → Local Watcher → R2 Upload → Cloudflare Worker → Deepgram Transcription
                                                     ↓
                                                D1 Database
                                                     ↓
                                            Vector Embeddings
                                                     ↓
                                        RAG-Powered LLM Interface
                                                     ↓
                                          Natural Language Queries
```

### The RAG Advantage
Your transcriptions aren't just stored - they're embedded into a vector database that enables:
- **Contextual Search**: "Find all discussions about hiring decisions"
- **Time-based Queries**: "What were my main priorities last month?"
- **Cross-reference Analysis**: "Compare what different clients said about pricing"
- **Memory Reconstruction**: "Recreate the meeting from yesterday afternoon"
- **Insight Extraction**: "What patterns exist in my one-on-ones?"

## Setup Instructions

### Prerequisites

- Node.js 18+ installed
- Cloudflare account
- Deepgram API key
- Wrangler CLI (`npm install -g wrangler`)

### 1. Set up Cloudflare R2 Buckets

```bash
cd scripts
./setup-r2-bucket.sh
```

This will:
- Create R2 buckets for audio files and transcriptions
- Set up CORS policies
- Configure lifecycle rules for cost optimization

### 2. Configure Local Uploader

```bash
cd local-uploader
cp .env.example .env
```

Edit `.env` with your configuration:
```env
R2_ACCOUNT_ID=your_cloudflare_account_id
R2_ACCESS_KEY_ID=your_r2_access_key
R2_SECRET_ACCESS_KEY=your_r2_secret_key
R2_BUCKET_NAME=myhippo-audio-files
WATCH_DIRECTORY=/path/to/your/audio/files
PROCESSED_DIRECTORY=/path/to/processed/files
```

Install dependencies and start:
```bash
npm install
npm start
```

### 3. Deploy Cloudflare Worker

```bash
cd cloudflare-worker
npm install

# Create D1 database
wrangler d1 create myhippo-transcriptions

# Update wrangler.toml with your database ID

# Initialize database schema
wrangler d1 execute myhippo-transcriptions --file=./schema.sql

# Add Deepgram API key
wrangler secret put DEEPGRAM_API_KEY
# Enter your Deepgram API key when prompted

# Deploy worker
npm run deploy
```

### 4. Set up R2 Event Notifications

In Cloudflare dashboard:
1. Go to R2 → your audio bucket → Settings
2. Add Event Notification:
   - Event types: Object create
   - Prefix filter: `audio/`
   - Queue name: `transcription-jobs`

## Usage

### Automatic Memory Capture

1. Place audio files in your configured watch directory
2. Files are automatically uploaded to R2
3. Worker processes files through Deepgram
4. Transcriptions are stored and indexed for RAG retrieval

### Querying Your Memory with RAG

The system provides multiple ways to interact with your transcribed memories:

#### Chat Interface
```bash
curl -X POST https://your-worker.workers.dev/api/chat \
  -H "X-API-Key: YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "What were the action items from my meeting with Sarah?",
    "context": "last_week"
  }'
```

#### Semantic Search
```bash
curl -X POST https://your-worker.workers.dev/api/search \
  -H "X-API-Key: YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "discussions about project timeline",
    "limit": 10
  }'
```

### Core API Endpoints

- `POST /api/chat` - Natural language queries with RAG
- `POST /api/search` - Semantic search across transcriptions
- `GET /api/status/{jobId}` - Check transcription job status
- `GET /api/result/{jobId}` - Get raw transcription result
- `POST /api/analyze` - Deep analysis with LLM
- `POST /api/transcribe` - Manual transcription trigger

### Monitoring

Access the dashboard at your worker URL to view:
- Daily statistics
- Recent transcription jobs
- Cost tracking
- Success rates

## Cost Breakdown

With 10 hours daily recording:
- Deepgram Nova: ~$62/month (240 hours @ $0.0043/minute)
- R2 Storage: ~$2/month (with lifecycle policies)
- Worker requests: ~$5/month
- **Total: ~$69/month**

## File Organization

```
audio/
├── 2024/
│   ├── 01/
│   │   ├── 15/
│   │   │   ├── recording1.mp3
│   │   │   └── recording2.mp3

transcriptions/
├── 2024/
│   ├── 01/
│   │   ├── 15/
│   │   │   ├── job-id-1.json
│   │   │   └── job-id-2.json
```

## Troubleshooting

### Common Issues

1. **Files not uploading**
   - Check `.env` configuration
   - Verify watch directory permissions
   - Check `uploader.log` for errors
   - Special characters in filenames are automatically sanitized

2. **Transcriptions failing**
   - Verify Deepgram API key: `wrangler secret list`
   - Check worker logs: `wrangler tail`
   - Ensure audio format is supported (MP3, WAV, M4A)

3. **High costs**
   - Review daily usage in dashboard
   - Check for duplicate transcriptions
   - Monitor via dashboard: `https://your-worker.workers.dev/dashboard`

4. **Duplicate transcriptions**
   - R2 event notifications handle transcription automatically
   - Don't manually trigger if files are uploaded via local uploader
   - System detects duplicate files by content hash

5. **Special characters in filenames**
   - Em-dashes (–), ampersands (&), and non-ASCII characters are automatically handled
   - Files are sanitized for upload but original names preserved in metadata

### Debug Commands

```bash
# View worker logs
wrangler tail

# Check D1 database
wrangler d1 execute myhippo-transcriptions --command="SELECT * FROM transcription_jobs ORDER BY created_at DESC LIMIT 10"

# Test manual transcription
curl -X POST https://your-worker.workers.dev/api/transcribe \
  -H "Content-Type: application/json" \
  -d '{"audioKey": "audio/2024/01/15/test.mp3"}'
```

## Security Considerations

### Implemented Security Features

- ✅ **API Key Authentication**: All API endpoints (except dashboard) require API key
- ✅ **Rate Limiting**: 100 requests/minute per IP address
- ✅ **Access Logging**: All requests logged with IP, country, and user agent
- ✅ **HTTPS Only**: Automatic with Cloudflare Workers
- ✅ **Private R2 Buckets**: Audio files not publicly accessible
- ✅ **Secure Secrets**: Deepgram API key stored as encrypted secret

### Setting Up Security

1. **Generate API Key**:
   ```bash
   openssl rand -hex 32
   ```

2. **Set API Key**:
   ```bash
   wrangler secret put API_KEY
   # Enter your generated key
   ```

3. **Using the API**:
   ```bash
   # With API key in header
   curl -H "X-API-Key: YOUR_KEY" https://your-worker.workers.dev/api/stats/today
   
   # With API key in query parameter
   curl "https://your-worker.workers.dev/api/stats/today?api_key=YOUR_KEY"
   ```

### Public vs Protected Endpoints

**Public (no auth required)**:
- `/dashboard` - Monitoring interface
- `/api/health` - Health check

**Protected (API key required)**:
- `/api/transcribe` - Manual transcription trigger
- `/api/status/{id}` - Job status
- `/api/result/{id}` - Get transcription
- `/api/stats/today` - Daily statistics
- `/api/jobs/recent` - Recent jobs

## Advanced RAG Features

### Memory Enhancement Capabilities

The system uses state-of-the-art RAG technology to transform your audio into queryable knowledge:

#### Intelligent Analysis
- **Action Item Extraction**: Automatically identifies and tracks commitments
- **Entity Recognition**: Extracts people, companies, projects, and topics
- **Sentiment Analysis**: Understand emotional context of conversations
- **Summary Generation**: Get concise overviews of lengthy discussions
- **Relationship Mapping**: Build a knowledge graph of your interactions

#### Query Examples
- "What promises did I make this week?"
- "Show me all conversations where we discussed budget"
- "What feedback have I received about my presentations?"
- "List all the book recommendations I've gotten"
- "What were the outcomes of my last 5 client calls?"

### Integration with LLMs

The system supports multiple LLM providers for enhanced analysis:
- **OpenAI GPT-4**: For complex reasoning and analysis
- **Cloudflare AI**: For fast, cost-effective queries
- **Custom Models**: Bring your own fine-tuned models

### Extending the System

- **Knowledge Graph Building**: Automatically construct relationship networks
- **Pattern Detection**: Identify recurring themes and trends
- **Predictive Insights**: Anticipate needs based on historical patterns
- **Export Capabilities**: Generate reports, summaries, and insights
- **API Integrations**: Connect with note-taking apps, CRMs, and calendars

## Recent Updates (August 2025)

### New Features
- **Special Character Handling**: Files with em-dashes (–), ampersands (&), and non-ASCII characters now upload successfully
- **Duplicate Detection**: System checks file content hash to avoid re-uploading/re-transcribing identical files
- **API Security**: Added API key authentication for all endpoints except dashboard
- **Rate Limiting**: Prevents abuse with 100 requests/minute limit per IP
- **Access Logging**: All API requests logged for monitoring and audit
- **R2 Event Handling**: Improved queue processor to handle both R2 events and manual triggers

### Bug Fixes
- Fixed duplicate transcriptions issue (R2 events + manual triggers)
- Fixed "env is not defined" error in queue processor
- Fixed missing uuidv4 import in queue processor
- Fixed special characters in metadata causing upload failures
- Fixed file path issues with WSL/Windows paths

### Performance Improvements
- Automatic duplicate detection saves on transcription costs
- Queue batching processes up to 10 jobs at once
- Lifecycle policies auto-delete old audio files after 30 days

## Support

For issues or questions:
- Check logs in both local uploader and worker
- Review Cloudflare and Deepgram documentation
- Monitor costs daily to avoid surprises
- See SECURITY.md for API key management