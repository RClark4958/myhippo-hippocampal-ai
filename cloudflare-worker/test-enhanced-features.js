#!/usr/bin/env node

/**
 * Test Script for Enhanced MyHippo Features
 * Tests all new Deepgram features and enhanced processing
 */

import fetch from 'node-fetch';
import dotenv from 'dotenv';
import { promises as fs } from 'fs';

dotenv.config();

const WORKER_URL = process.env.WORKER_URL || 'http://localhost:8787';
const API_KEY = process.env.API_KEY || '';

// Test configuration
const TEST_CONFIG = {
  userId: 'test_user_001',
  domain: 'business',
  customTopics: ['quarterly review', 'product launch', 'team expansion'],
  customIntents: ['schedule_meeting', 'assign_project', 'approve_budget'],
  keyterms: ['Q4', 'KPI', 'ROI', 'stakeholder', 'deliverable'],
  searchTerms: ['action item', 'follow up', 'deadline'],
  enableRedaction: true,
  redactionTypes: 'pci,ssn,email'
};

// Test queries for enhanced chat
const TEST_QUERIES = [
  {
    query: "What action items were discussed in yesterday's meeting?",
    expectedContext: ['action_items', 'meeting_records']
  },
  {
    query: "Show me all decisions made this week",
    expectedContext: ['decisions', 'temporal_filter']
  },
  {
    query: "What medical appointments do I have?",
    expectedContext: ['medical_records', 'appointments']
  },
  {
    query: "Summarize today's conversations",
    expectedContext: ['summary', 'temporal_filter', 'conversation_type']
  },
  {
    query: "Find discussions about the budget",
    expectedContext: ['keyword_search', 'topics']
  }
];

class EnhancedFeatureTester {
  constructor() {
    this.results = {
      passed: [],
      failed: [],
      warnings: []
    };
  }

  /**
   * Test 1: Configuration Management
   */
  async testConfigurationAPI() {
    console.log('\n🧪 Testing Configuration API...\n');
    
    try {
      // Get current configuration
      console.log('  1. Getting current configuration...');
      const getResponse = await fetch(`${WORKER_URL}/api/config?userId=${TEST_CONFIG.userId}`, {
        headers: { 'Authorization': `Bearer ${API_KEY}` }
      });
      const currentConfig = await getResponse.json();
      console.log('     ✓ Retrieved configuration');
      
      // Update configuration
      console.log('  2. Updating configuration...');
      const updateResponse = await fetch(`${WORKER_URL}/api/config`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          userId: TEST_CONFIG.userId,
          config: TEST_CONFIG
        })
      });
      const updateResult = await updateResponse.json();
      
      if (updateResult.success) {
        console.log('     ✓ Configuration updated successfully');
        this.results.passed.push('Configuration API - Update');
      } else {
        throw new Error('Failed to update configuration');
      }
      
      // Add custom topics
      console.log('  3. Adding custom topics...');
      const topicsResponse = await fetch(`${WORKER_URL}/api/config/topics`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          userId: TEST_CONFIG.userId,
          topics: ['innovation', 'sustainability', 'growth strategy']
        })
      });
      const topicsResult = await topicsResponse.json();
      
      if (topicsResult.success) {
        console.log('     ✓ Custom topics added');
        this.results.passed.push('Configuration API - Custom Topics');
      }
      
      // Add keyterms
      console.log('  4. Adding keyterms...');
      const keytermsResponse = await fetch(`${WORKER_URL}/api/config/keyterms`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          userId: TEST_CONFIG.userId,
          keyterms: ['MyHippo', 'CloudFlare', 'Deepgram']
        })
      });
      const keytermsResult = await keytermsResponse.json();
      
      if (keytermsResult.success) {
        console.log('     ✓ Keyterms added');
        this.results.passed.push('Configuration API - Keyterms');
      }
      
      // Set domain
      console.log('  5. Setting domain...');
      const domainResponse = await fetch(`${WORKER_URL}/api/config/domain`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          userId: TEST_CONFIG.userId,
          domain: 'medical'
        })
      });
      const domainResult = await domainResponse.json();
      
      if (domainResult.success) {
        console.log('     ✓ Domain set to medical');
        this.results.passed.push('Configuration API - Domain Setting');
      }
      
    } catch (error) {
      console.error('     ✗ Configuration API test failed:', error.message);
      this.results.failed.push(`Configuration API: ${error.message}`);
    }
  }

  /**
   * Test 2: Enhanced Chat Queries
   */
  async testEnhancedChatQueries() {
    console.log('\n🧪 Testing Enhanced Chat Queries...\n');
    
    for (const testQuery of TEST_QUERIES) {
      try {
        console.log(`  Testing: "${testQuery.query}"`);
        
        const response = await fetch(`${WORKER_URL}/api/chat/message`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            sessionId: 'test_session_001',
            message: testQuery.query,
            userId: TEST_CONFIG.userId
          })
        });
        
        const result = await response.json();
        
        // Check if response contains expected context
        if (result.response) {
          console.log('     ✓ Query processed successfully');
          
          // Check response length (should be detailed)
          if (result.response.length > 500) {
            console.log('     ✓ Detailed response generated');
            this.results.passed.push(`Enhanced Query: ${testQuery.query.substring(0, 30)}...`);
          } else {
            console.log('     ⚠ Response may be too brief');
            this.results.warnings.push(`Brief response for: ${testQuery.query}`);
          }
          
          // Check if context was found
          if (result.context && result.context.length > 0) {
            console.log(`     ✓ Found ${result.context.length} context items`);
          } else {
            console.log('     ⚠ No context found');
            this.results.warnings.push(`No context for: ${testQuery.query}`);
          }
        } else {
          throw new Error('No response generated');
        }
        
      } catch (error) {
        console.error(`     ✗ Query failed: ${error.message}`);
        this.results.failed.push(`Chat Query: ${testQuery.query} - ${error.message}`);
      }
    }
  }

  /**
   * Test 3: Simulate Transcription with All Features
   */
  async testTranscriptionPipeline() {
    console.log('\n🧪 Testing Transcription Pipeline...\n');
    
    try {
      // Create a mock transcription job
      console.log('  1. Creating mock transcription job...');
      
      const mockTranscriptionData = {
        audioKey: 'audio/2024/01/15/meeting_test.mp3',
        metadata: {
          domain: 'business',
          duration: 1800, // 30 minutes
          fileSize: 15000000 // 15MB
        }
      };
      
      const response = await fetch(`${WORKER_URL}/api/transcribe`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(mockTranscriptionData)
      });
      
      const result = await response.json();
      
      if (result.jobId) {
        console.log(`     ✓ Job created: ${result.jobId}`);
        this.results.passed.push('Transcription Pipeline - Job Creation');
        
        // Check job status
        console.log('  2. Checking job status...');
        const statusResponse = await fetch(`${WORKER_URL}/api/status/${result.jobId}`, {
          headers: { 'Authorization': `Bearer ${API_KEY}` }
        });
        const status = await statusResponse.json();
        
        console.log(`     ✓ Job status: ${status.status}`);
        
        // Note: In a real test, we'd wait for completion and check results
        console.log('     ℹ Note: Full transcription requires actual audio file');
        
      } else {
        throw new Error('No job ID returned');
      }
      
    } catch (error) {
      console.error('     ✗ Transcription pipeline test failed:', error.message);
      this.results.failed.push(`Transcription Pipeline: ${error.message}`);
    }
  }

  /**
   * Test 4: Database Schema Validation
   */
  async testDatabaseSchema() {
    console.log('\n🧪 Testing Database Schema...\n');
    
    const requiredTables = [
      'transcription_catalog',
      'action_items',
      'conversation_participants',
      'meeting_records',
      'medical_records',
      'sentiment_analysis',
      'conversation_questions',
      'transcription_topics',
      'transcription_entities'
    ];
    
    console.log('  Checking for required tables:');
    for (const table of requiredTables) {
      // Note: This would need actual database access to verify
      console.log(`     ℹ ${table} - verification requires database access`);
    }
    
    this.results.warnings.push('Database schema validation requires direct database access');
  }

  /**
   * Test 5: Vector Embedding Enrichment
   */
  async testVectorEmbeddings() {
    console.log('\n🧪 Testing Vector Embedding Enrichment...\n');
    
    try {
      console.log('  1. Testing search with enriched embeddings...');
      
      const searchResponse = await fetch(`${WORKER_URL}/api/search`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          query: 'action items from last meeting about budget',
          limit: 5
        })
      });
      
      const searchResults = await searchResponse.json();
      
      if (searchResults.results) {
        console.log(`     ✓ Search returned ${searchResults.results.length} results`);
        
        // Check if results have enriched metadata
        const firstResult = searchResults.results[0];
        if (firstResult?.metadata) {
          const hasEnrichedData = 
            firstResult.metadata.conversationType ||
            firstResult.metadata.temporalPosition ||
            firstResult.metadata.importance;
          
          if (hasEnrichedData) {
            console.log('     ✓ Results contain enriched metadata');
            this.results.passed.push('Vector Embeddings - Enriched Metadata');
          } else {
            console.log('     ⚠ Metadata may not be fully enriched');
            this.results.warnings.push('Vector embeddings lack some enrichment');
          }
        }
      } else {
        console.log('     ⚠ No search results returned');
        this.results.warnings.push('No vector search results');
      }
      
    } catch (error) {
      console.error('     ✗ Vector embedding test failed:', error.message);
      this.results.failed.push(`Vector Embeddings: ${error.message}`);
    }
  }

  /**
   * Run all tests
   */
  async runAllTests() {
    console.log('━'.repeat(60));
    console.log('  MyHippo Enhanced Features Test Suite');
    console.log('━'.repeat(60));
    
    await this.testConfigurationAPI();
    await this.testEnhancedChatQueries();
    await this.testTranscriptionPipeline();
    await this.testDatabaseSchema();
    await this.testVectorEmbeddings();
    
    this.printResults();
  }

  /**
   * Print test results summary
   */
  printResults() {
    console.log('\n' + '═'.repeat(60));
    console.log('  TEST RESULTS SUMMARY');
    console.log('═'.repeat(60));
    
    console.log(`\n✅ PASSED: ${this.results.passed.length} tests`);
    this.results.passed.forEach(test => {
      console.log(`   • ${test}`);
    });
    
    if (this.results.warnings.length > 0) {
      console.log(`\n⚠️  WARNINGS: ${this.results.warnings.length} issues`);
      this.results.warnings.forEach(warning => {
        console.log(`   • ${warning}`);
      });
    }
    
    if (this.results.failed.length > 0) {
      console.log(`\n❌ FAILED: ${this.results.failed.length} tests`);
      this.results.failed.forEach(test => {
        console.log(`   • ${test}`);
      });
    }
    
    console.log('\n' + '═'.repeat(60));
    
    const totalTests = this.results.passed.length + this.results.failed.length;
    const successRate = totalTests > 0 
      ? ((this.results.passed.length / totalTests) * 100).toFixed(1)
      : 0;
    
    console.log(`  Success Rate: ${successRate}%`);
    console.log('═'.repeat(60) + '\n');
    
    // Exit with appropriate code
    process.exit(this.results.failed.length > 0 ? 1 : 0);
  }
}

// Run tests
async function main() {
  const tester = new EnhancedFeatureTester();
  
  try {
    await tester.runAllTests();
  } catch (error) {
    console.error('\n❌ Test suite failed:', error);
    process.exit(1);
  }
}

// Check if running directly
if (process.argv[1] === new URL(import.meta.url).pathname) {
  main();
}

export default EnhancedFeatureTester;