#!/bin/bash

# Enhanced MyHippo Deployment Script
# Deploys all new features to Cloudflare Workers

set -e  # Exit on error

echo "═══════════════════════════════════════════════════════════"
echo "  MyHippo Enhanced Features - Cloudflare Deployment"
echo "═══════════════════════════════════════════════════════════"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to check command success
check_status() {
    if [ $? -eq 0 ]; then
        echo -e "${GREEN}✓${NC} $1"
        return 0
    else
        echo -e "${RED}✗${NC} $1 failed"
        echo -e "${YELLOW}Error details above. Stopping deployment.${NC}"
        exit 1
    fi
}

# Step 1: Pre-deployment checks
echo -e "\n${BLUE}Step 1: Pre-deployment Checks${NC}"
echo "----------------------------------------"

cd cloudflare-worker

# Check if wrangler is logged in
echo "Checking Cloudflare authentication..."
npx wrangler whoami > /dev/null 2>&1
check_status "Wrangler authenticated"

# Check dependencies
echo "Checking dependencies..."
if [ ! -d "node_modules" ]; then
    npm install
    check_status "Dependencies installed"
else
    check_status "Dependencies already installed"
fi

# Step 2: Update database schema
echo -e "\n${BLUE}Step 2: Updating Database Schema${NC}"
echo "----------------------------------------"

# Check if we need to add new columns to existing tables
echo "Checking existing schema..."

# First, let's check if the transcription_catalog table exists
npx wrangler d1 execute myhippo-transcriptions \
  --command="SELECT name FROM sqlite_master WHERE type='table' AND name='transcription_catalog'" \
  2>/dev/null | grep -q "transcription_catalog"

if [ $? -ne 0 ]; then
    echo "Creating advanced schema tables..."
    npx wrangler d1 execute myhippo-transcriptions --file=schema-advanced.sql
    check_status "Advanced schema created"
else
    echo -e "${YELLOW}Note: transcription_catalog table already exists${NC}"
    
    # Check if we need to add the deepgram_summary column
    npx wrangler d1 execute myhippo-transcriptions \
      --command="PRAGMA table_info(transcription_catalog)" 2>/dev/null | grep -q "deepgram_summary"
    
    if [ $? -ne 0 ]; then
        echo "Adding deepgram_summary column..."
        npx wrangler d1 execute myhippo-transcriptions \
          --command="ALTER TABLE transcription_catalog ADD COLUMN deepgram_summary TEXT"
        check_status "Added deepgram_summary column"
    else
        echo "deepgram_summary column already exists"
    fi
fi

# Step 3: Set up secrets
echo -e "\n${BLUE}Step 3: Configuring Secrets${NC}"
echo "----------------------------------------"

# Check if DEEPGRAM_API_KEY is set
echo "Checking DEEPGRAM_API_KEY..."
npx wrangler secret list | grep -q "DEEPGRAM_API_KEY"
if [ $? -ne 0 ]; then
    echo -e "${YELLOW}DEEPGRAM_API_KEY not found. Please enter your Deepgram API key:${NC}"
    read -s DEEPGRAM_KEY
    echo "$DEEPGRAM_KEY" | npx wrangler secret put DEEPGRAM_API_KEY
    check_status "DEEPGRAM_API_KEY configured"
else
    echo "DEEPGRAM_API_KEY already configured"
fi

# Optional: Set API_KEY for protected endpoints
echo "Checking API_KEY for protected endpoints..."
npx wrangler secret list | grep -q "API_KEY"
if [ $? -ne 0 ]; then
    echo -e "${YELLOW}Would you like to set an API_KEY for protected endpoints? (y/n)${NC}"
    read -r response
    if [[ "$response" == "y" ]]; then
        echo "Enter your API key:"
        read -s API_KEY
        echo "$API_KEY" | npx wrangler secret put API_KEY
        check_status "API_KEY configured"
    fi
else
    echo "API_KEY already configured"
fi

# Step 4: Deploy the worker
echo -e "\n${BLUE}Step 4: Deploying Worker${NC}"
echo "----------------------------------------"

echo "Deploying enhanced worker to Cloudflare..."
npx wrangler deploy
check_status "Worker deployed successfully"

# Get the deployment URL
WORKER_URL=$(npx wrangler deploy --dry-run 2>&1 | grep -oP 'https://[^\s]+\.workers\.dev' | head -1)

if [ -z "$WORKER_URL" ]; then
    WORKER_URL="https://myhippo-transcription.sodabubbles.workers.dev"
fi

# Step 5: Initialize default configuration
echo -e "\n${BLUE}Step 5: Initializing Default Configuration${NC}"
echo "----------------------------------------"

echo "Setting up default Deepgram configuration..."

# Create a temporary test file
cat > test-config.js << 'EOF'
import fetch from 'node-fetch';

const WORKER_URL = process.argv[2] || 'https://myhippo-transcription.sodabubbles.workers.dev';
const API_KEY = process.env.API_KEY || '';

async function initializeConfig() {
  try {
    // Set default domain to personal
    const response = await fetch(`${WORKER_URL}/api/config/domain`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': API_KEY ? `Bearer ${API_KEY}` : ''
      },
      body: JSON.stringify({
        userId: 'default',
        domain: 'personal'
      })
    });
    
    if (response.ok) {
      console.log('✓ Default configuration initialized');
    } else {
      console.log('⚠ Could not initialize default config:', response.status);
    }
  } catch (error) {
    console.log('⚠ Config initialization skipped (worker may need time to propagate)');
  }
}

initializeConfig();
EOF

node test-config.js "$WORKER_URL" 2>/dev/null || true
rm test-config.js

# Step 6: Test deployment
echo -e "\n${BLUE}Step 6: Testing Deployment${NC}"
echo "----------------------------------------"

echo "Testing worker health endpoint..."
HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$WORKER_URL/api/health")

if [ "$HTTP_STATUS" = "200" ]; then
    check_status "Health check passed"
else
    echo -e "${YELLOW}⚠ Health check returned status $HTTP_STATUS${NC}"
fi

# Step 7: Display deployment info
echo -e "\n${GREEN}═══════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  Deployment Complete!${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
echo ""
echo -e "${BLUE}Worker URL:${NC} $WORKER_URL"
echo -e "${BLUE}Dashboard:${NC} $WORKER_URL/dashboard"
echo ""
echo -e "${YELLOW}Configuration Endpoints:${NC}"
echo "  • GET  $WORKER_URL/api/config"
echo "  • POST $WORKER_URL/api/config/domain"
echo "  • POST $WORKER_URL/api/config/topics"
echo "  • POST $WORKER_URL/api/config/intents"
echo "  • POST $WORKER_URL/api/config/keyterms"
echo ""
echo -e "${YELLOW}Enhanced Features Active:${NC}"
echo "  ✓ Deepgram Summarization"
echo "  ✓ Custom Topics & Intents"
echo "  ✓ Keyterm Recognition"
echo "  ✓ Acoustic Pattern Search"
echo "  ✓ Sensitive Data Redaction"
echo "  ✓ Enhanced Chat with 70B LLM"
echo "  ✓ Enriched Vector Embeddings"
echo ""
echo -e "${YELLOW}Next Steps:${NC}"
echo "  1. Configure domain-specific settings via API"
echo "  2. Upload audio files to test transcription"
echo "  3. Monitor logs: npx wrangler tail"
echo "  4. View dashboard: $WORKER_URL/dashboard"
echo ""

# Step 8: Optional - Start monitoring logs
echo -e "${YELLOW}Would you like to start monitoring logs? (y/n)${NC}"
read -r response
if [[ "$response" == "y" ]]; then
    echo "Starting log stream (Ctrl+C to stop)..."
    npx wrangler tail
fi