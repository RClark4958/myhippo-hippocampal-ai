#!/bin/bash

# MyHippo Enhanced Features Testing Script
# Run this to test all new features locally

echo "═══════════════════════════════════════════════════════════"
echo "  MyHippo Enhanced Features - Local Testing"
echo "═══════════════════════════════════════════════════════════"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
WORKER_DIR="cloudflare-worker"
UPLOADER_DIR="local-uploader"

# Function to check command success
check_status() {
    if [ $? -eq 0 ]; then
        echo -e "${GREEN}✓${NC} $1"
    else
        echo -e "${RED}✗${NC} $1"
        exit 1
    fi
}

# Step 1: Check environment
echo -e "\n${YELLOW}Step 1: Checking Environment${NC}"
echo "----------------------------------------"

# Check Node.js
node --version > /dev/null 2>&1
check_status "Node.js installed"

# Check npm
npm --version > /dev/null 2>&1
check_status "npm installed"

# Check wrangler
npx wrangler --version > /dev/null 2>&1
check_status "Wrangler CLI available"

# Step 2: Install dependencies
echo -e "\n${YELLOW}Step 2: Installing Dependencies${NC}"
echo "----------------------------------------"

cd $WORKER_DIR
npm install > /dev/null 2>&1
check_status "Worker dependencies installed"

cd ../$UPLOADER_DIR
npm install > /dev/null 2>&1
check_status "Uploader dependencies installed"
cd ..

# Step 3: Start local worker
echo -e "\n${YELLOW}Step 3: Starting Local Worker${NC}"
echo "----------------------------------------"

cd $WORKER_DIR

# Create a test wrangler.toml if needed
if [ ! -f "wrangler.toml" ]; then
    echo -e "${YELLOW}Creating test wrangler.toml...${NC}"
    cat > wrangler.toml << 'EOF'
name = "myhippo-transcription-test"
main = "src/index.js"
compatibility_date = "2024-01-15"

[env.development]
workers_dev = true

# KV Namespaces
[[kv_namespaces]]
binding = "KV"
id = "test_kv_namespace"
preview_id = "test_kv_namespace"

# D1 Database
[[d1_databases]]
binding = "DB"
database_name = "myhippo-transcriptions-test"
database_id = "test_database_id"

# R2 Buckets
[[r2_buckets]]
binding = "AUDIO_BUCKET"
bucket_name = "myhippo-audio-files-test"

[[r2_buckets]]
binding = "TRANSCRIPTION_BUCKET"
bucket_name = "myhippo-transcriptions-test"

# Queues
[[queues.producers]]
queue = "transcription-jobs-test"
binding = "TRANSCRIPTION_QUEUE"

[[queues.consumers]]
queue = "transcription-jobs-test"
max_batch_size = 10
max_batch_timeout = 30

# AI Bindings
[ai]
binding = "AI"

# Vectorize
[[vectorize]]
binding = "VECTOR_INDEX"
index_name = "transcription-embeddings-test"

# Environment Variables
[vars]
DEEPGRAM_API_URL = "https://api.deepgram.com/v1/listen"
TRANSCRIPTION_MODEL = "nova-2"
LANGUAGE = "en"
LOG_LEVEL = "debug"
EOF
    check_status "Test wrangler.toml created"
fi

# Start wrangler in background
echo "Starting worker locally..."
npx wrangler dev --local --port 8787 > worker.log 2>&1 &
WORKER_PID=$!
sleep 5

# Check if worker started
curl -s http://localhost:8787/api/health > /dev/null 2>&1
check_status "Worker started on port 8787"

# Step 4: Initialize database
echo -e "\n${YELLOW}Step 4: Initializing Database${NC}"
echo "----------------------------------------"

# Create tables
npx wrangler d1 execute myhippo-transcriptions-test --local --file=schema-advanced.sql > /dev/null 2>&1
check_status "Advanced schema created"

# Step 5: Run enhanced feature tests
echo -e "\n${YELLOW}Step 5: Running Enhanced Feature Tests${NC}"
echo "----------------------------------------"

cd ..
node $WORKER_DIR/test-enhanced-features.js

# Step 6: Test configuration management
echo -e "\n${YELLOW}Step 6: Testing Configuration Management${NC}"
echo "----------------------------------------"

# Test setting domain configuration
curl -X POST http://localhost:8787/api/config/domain \
  -H "Content-Type: application/json" \
  -d '{"userId": "test_user", "domain": "medical"}' \
  -s > /dev/null 2>&1
check_status "Domain configuration set"

# Test adding custom topics
curl -X POST http://localhost:8787/api/config/topics \
  -H "Content-Type: application/json" \
  -d '{"userId": "test_user", "topics": ["patient care", "diagnosis", "treatment plan"]}' \
  -s > /dev/null 2>&1
check_status "Custom topics added"

# Test adding keyterms
curl -X POST http://localhost:8787/api/config/keyterms \
  -H "Content-Type: application/json" \
  -d '{"userId": "test_user", "keyterms": ["Dr. Smith", "Memorial Hospital", "COVID-19"]}' \
  -s > /dev/null 2>&1
check_status "Keyterms added"

# Step 7: Test chat with enhanced queries
echo -e "\n${YELLOW}Step 7: Testing Enhanced Chat Queries${NC}"
echo "----------------------------------------"

# Create a test session
SESSION_ID=$(uuidv4 2>/dev/null || echo "test-session-$(date +%s)")

# Test meeting query
echo "Testing meeting-related query..."
RESPONSE=$(curl -X POST http://localhost:8787/api/chat/message \
  -H "Content-Type: application/json" \
  -d "{\"sessionId\": \"$SESSION_ID\", \"message\": \"What action items came from yesterday's meeting?\"}" \
  -s)

if [[ $RESPONSE == *"response"* ]]; then
    check_status "Meeting query processed"
else
    echo -e "${RED}✗${NC} Meeting query failed"
fi

# Test medical query
echo "Testing medical-related query..."
RESPONSE=$(curl -X POST http://localhost:8787/api/chat/message \
  -H "Content-Type: application/json" \
  -d "{\"sessionId\": \"$SESSION_ID\", \"message\": \"What were my symptoms during the last doctor visit?\"}" \
  -s)

if [[ $RESPONSE == *"response"* ]]; then
    check_status "Medical query processed"
else
    echo -e "${RED}✗${NC} Medical query failed"
fi

# Step 8: Cleanup
echo -e "\n${YELLOW}Step 8: Cleanup${NC}"
echo "----------------------------------------"

# Kill worker process
if [ ! -z "$WORKER_PID" ]; then
    kill $WORKER_PID 2>/dev/null
    check_status "Worker process stopped"
fi

# Summary
echo -e "\n═══════════════════════════════════════════════════════════"
echo -e "${GREEN}  Testing Complete!${NC}"
echo "═══════════════════════════════════════════════════════════"
echo ""
echo "Next steps:"
echo "1. Review worker.log for detailed output"
echo "2. Deploy to Cloudflare with: npm run deploy"
echo "3. Test with real audio files"
echo ""
echo "To test with real audio:"
echo "  1. Place audio files in your watch directory"
echo "  2. Start the uploader: cd local-uploader && npm start"
echo "  3. Monitor logs for processing"
echo ""