# LobeChat Integration with MyHippo

This guide explains how to connect your LobeChat instance to MyHippo's transcription search system.

## Overview

MyHippo now provides an OpenAI-compatible API that allows LobeChat to search and query your audio transcriptions using natural language. The system uses RAG (Retrieval-Augmented Generation) to find relevant context from your recordings and provide intelligent responses.

## Setup Instructions

### 1. Deploy the Updated Worker

First, deploy the enhanced Cloudflare Worker with the new chat capabilities:

```bash
cd cloudflare-worker

# Initialize the new database tables
wrangler d1 execute myhippo-transcriptions --file=schema-enhanced.sql

# Create the Vectorize index (one-time setup)
wrangler vectorize create myhippo-transcriptions-index --dimensions=768 --metric=cosine

# Deploy the worker
npm run deploy
```

### 2. Configure LobeChat

In your LobeChat instance, add MyHippo as a custom model provider:

#### Option A: Using LobeChat Settings UI

1. Open LobeChat Settings
2. Navigate to "Language Model" section
3. Click "Add Custom Model"
4. Enter the following details:
   - **Provider Name**: MyHippo
   - **API Endpoint**: `https://your-worker-name.workers.dev/v1`
   - **API Key**: (leave blank if no auth, or use your configured API key)
   - **Model ID**: `myhippo-rag`
   - **Display Name**: MyHippo Transcriptions

#### Option B: Using Environment Variables

Add these to your LobeChat deployment:

```env
# Custom OpenAI-compatible endpoint
CUSTOM_MODELS=myhippo-rag
MYHIPPO_RAG_API_BASE=https://your-worker-name.workers.dev/v1
MYHIPPO_RAG_API_KEY=your-api-key-if-needed
```

#### Option C: Using LobeChat's Model Configuration

Add this to your LobeChat model configuration:

```json
{
  "id": "myhippo-rag",
  "provider": "openai",
  "name": "MyHippo Transcriptions",
  "apiBase": "https://your-worker-name.workers.dev/v1",
  "apiKey": "your-api-key-if-needed"
}
```

### 3. Using MyHippo in LobeChat

Once configured, you can:

1. **Select the MyHippo model** from the model dropdown in LobeChat
2. **Ask questions** about your recordings:
   - "What did I talk about yesterday?"
   - "Find conversations about the project meeting"
   - "When did I mention John's birthday?"
   - "Summarize my recordings from last week"
   - "What topics have I discussed most frequently?"

### 4. Features Available

- **Semantic Search**: Uses vector embeddings to find contextually relevant recordings
- **Entity Recognition**: Searches for people, places, dates mentioned in recordings
- **Topic Extraction**: Identifies and searches by main topics discussed
- **Time-based Queries**: Find recordings from specific dates or date ranges
- **Context-Aware Responses**: RAG system provides responses based on actual transcript content

## API Endpoints

The MyHippo worker exposes these OpenAI-compatible endpoints for LobeChat:

- `POST /v1/chat/completions` - Main chat endpoint
- `GET /v1/models` - Lists available models

## Additional Chat API Endpoints

For custom integrations beyond LobeChat:

- `POST /api/chat/message` - Send a chat message
- `POST /api/chat/session` - Create a new chat session
- `GET /api/chat/sessions` - List chat sessions
- `GET /api/chat/session/{id}` - Get session messages
- `POST /api/search` - Direct search in transcriptions
- `GET /api/insights/daily` - Get daily insights and summaries

## Example Queries

Here are some example questions you can ask in LobeChat:

1. **Information Retrieval**
   - "What did I discuss in yesterday's meeting?"
   - "Find all mentions of the budget proposal"
   - "When did I last talk about vacation plans?"

2. **Summaries and Insights**
   - "Summarize my recordings from this week"
   - "What were the main topics I covered today?"
   - "List all the people I mentioned in recordings this month"

3. **Pattern Recognition**
   - "What topics do I discuss most frequently?"
   - "Show me recordings where I mentioned deadlines"
   - "Find conversations about health and fitness"

## Troubleshooting

### Connection Issues
- Verify the worker URL is correct
- Check CORS settings if using from a browser
- Ensure the worker is deployed successfully

### No Results Found
- Confirm transcriptions are being processed and cataloged
- Check that the vector index is created and populated
- Verify the enhanced schema is applied to the database

### Authentication Errors
- If using API key authentication, ensure it's correctly configured
- Check the worker logs using `wrangler tail`

## Privacy and Security

- All data remains in your Cloudflare account
- Transcriptions are processed and stored in your R2 buckets
- Vector embeddings are stored in your Vectorize index
- No data is sent to external services except Deepgram for initial transcription

## Performance Tips

1. **Optimize Chunk Size**: Adjust chunk size in `transcription-processor.js` for better context retrieval
2. **Index Maintenance**: Periodically check vector index performance
3. **Query Optimization**: Use specific keywords for faster searches
4. **Cache Results**: Frequently accessed data is cached automatically

## Advanced Configuration

### Custom System Prompts

You can customize the AI assistant's behavior by modifying the system prompt in `openai-api.js`:

```javascript
const systemPrompt = `You are MyHippo Assistant, specialized in...`
```

### Adjusting Context Window

Modify the number of relevant chunks returned in searches:

```javascript
const context = await processor.searchTranscriptions(query, 10); // Change 10 to desired number
```

### Using Different AI Models

The worker supports multiple Cloudflare AI models. Update in `openai-api.js`:

```javascript
await env.AI.run('@cf/meta/llama-2-7b-chat-int8', { // Change model here
```

## Support

For issues or questions:
1. Check worker logs: `wrangler tail`
2. Review database entries: `wrangler d1 execute myhippo-transcriptions --command="SELECT * FROM transcription_catalog"`
3. Verify vector index: Check Cloudflare dashboard for Vectorize status