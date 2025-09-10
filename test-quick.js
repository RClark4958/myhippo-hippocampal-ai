#!/usr/bin/env node

/**
 * Quick Test Script for Core Functionality
 * Run this to quickly verify the system is working
 */

import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Test imports from our new modules
async function testImports() {
  console.log('Testing module imports...\n');
  
  const tests = [
    {
      name: 'Deepgram Configuration',
      path: './cloudflare-worker/src/config/deepgram-config.js',
      test: async () => {
        const config = await import('./cloudflare-worker/src/config/deepgram-config.js');
        return config.DEFAULT_DEEPGRAM_CONFIG && config.getDomainConfig;
      }
    },
    {
      name: 'LLM Configuration',
      path: './cloudflare-worker/src/config/llm-config.js',
      test: async () => {
        const config = await import('./cloudflare-worker/src/config/llm-config.js');
        return config.LLM_MODELS && config.getModelParameters;
      }
    },
    {
      name: 'Configuration API',
      path: './cloudflare-worker/src/handlers/config-api.js',
      test: async () => {
        const api = await import('./cloudflare-worker/src/handlers/config-api.js');
        return api.getConfiguration && api.updateConfiguration;
      }
    },
    {
      name: 'Enhanced Chat Service',
      path: './cloudflare-worker/src/services/chat-service.js',
      test: async () => {
        const ChatService = (await import('./cloudflare-worker/src/services/chat-service.js')).default;
        return typeof ChatService === 'function';
      }
    },
    {
      name: 'Advanced Conversation Analyzer',
      path: './cloudflare-worker/src/services/advanced-conversation-analyzer.js',
      test: async () => {
        const AdvancedConversationAnalyzer = (await import('./cloudflare-worker/src/services/advanced-conversation-analyzer.js')).default;
        return typeof AdvancedConversationAnalyzer === 'function';
      }
    }
  ];
  
  let passed = 0;
  let failed = 0;
  
  for (const test of tests) {
    try {
      const result = await test.test();
      if (result) {
        console.log(`✅ ${test.name}`);
        passed++;
      } else {
        console.log(`❌ ${test.name} - Module loaded but exports missing`);
        failed++;
      }
    } catch (error) {
      console.log(`❌ ${test.name} - ${error.message}`);
      failed++;
    }
  }
  
  console.log(`\n${passed} passed, ${failed} failed\n`);
  return failed === 0;
}

// Test configuration generation
async function testConfigurationGeneration() {
  console.log('Testing configuration generation...\n');
  
  const { 
    getDomainConfig, 
    detectDomain, 
    buildDeepgramParams 
  } = await import('./cloudflare-worker/src/config/deepgram-config.js');
  
  const tests = [
    {
      name: 'Medical domain detection',
      test: () => {
        const domain = detectDomain('audio/medical/consultation.mp3');
        return domain === 'medical';
      }
    },
    {
      name: 'Business domain configuration',
      test: () => {
        const config = getDomainConfig('business');
        return config.customTopics.includes('action items') && 
               config.customIntents.includes('assign_task');
      }
    },
    {
      name: 'Deepgram params building',
      test: () => {
        const config = getDomainConfig('medical');
        const params = buildDeepgramParams(config);
        return params.has('custom_topics') && 
               params.has('redact') &&
               params.get('smart_format') === 'true';
      }
    }
  ];
  
  let passed = 0;
  let failed = 0;
  
  for (const test of tests) {
    try {
      const result = test.test();
      if (result) {
        console.log(`✅ ${test.name}`);
        passed++;
      } else {
        console.log(`❌ ${test.name} - Test returned false`);
        failed++;
      }
    } catch (error) {
      console.log(`❌ ${test.name} - ${error.message}`);
      failed++;
    }
  }
  
  console.log(`\n${passed} passed, ${failed} failed\n`);
  return failed === 0;
}

// Test LLM configuration
async function testLLMConfiguration() {
  console.log('Testing LLM configuration...\n');
  
  const { 
    LLM_MODELS,
    TASK_MODEL_MAP,
    getModelParameters 
  } = await import('./cloudflare-worker/src/config/llm-config.js');
  
  const tests = [
    {
      name: 'Critical model configured',
      test: () => LLM_MODELS.CRITICAL === '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
    },
    {
      name: 'Chat response uses 70B model',
      test: () => TASK_MODEL_MAP.CHAT_RESPONSE === LLM_MODELS.CRITICAL
    },
    {
      name: 'Chat response parameters',
      test: () => {
        const params = getModelParameters(LLM_MODELS.CRITICAL, 'CHAT_RESPONSE');
        return params.max_tokens === 2000 && params.temperature === 0.65;
      }
    },
    {
      name: 'Action items uses enhanced tokens',
      test: () => {
        const params = getModelParameters(LLM_MODELS.CRITICAL, 'ACTION_ITEM_EXTRACTION');
        return params.max_tokens === 600;
      }
    }
  ];
  
  let passed = 0;
  let failed = 0;
  
  for (const test of tests) {
    try {
      const result = test.test();
      if (result) {
        console.log(`✅ ${test.name}`);
        passed++;
      } else {
        console.log(`❌ ${test.name} - Test returned false`);
        failed++;
      }
    } catch (error) {
      console.log(`❌ ${test.name} - ${error.message}`);
      failed++;
    }
  }
  
  console.log(`\n${passed} passed, ${failed} failed\n`);
  return failed === 0;
}

// Main test runner
async function runTests() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  MyHippo Quick Functionality Test');
  console.log('═══════════════════════════════════════════════════════════');
  console.log('');
  
  const results = [];
  
  // Run all test suites
  results.push(await testImports());
  results.push(await testConfigurationGeneration());
  results.push(await testLLMConfiguration());
  
  // Summary
  console.log('═══════════════════════════════════════════════════════════');
  const allPassed = results.every(r => r);
  
  if (allPassed) {
    console.log('✅ All tests passed! The system is ready for deployment.');
  } else {
    console.log('❌ Some tests failed. Please review the errors above.');
  }
  console.log('═══════════════════════════════════════════════════════════');
  
  process.exit(allPassed ? 0 : 1);
}

// Run tests
runTests().catch(error => {
  console.error('Test runner failed:', error);
  process.exit(1);
});