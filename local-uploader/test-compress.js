#!/usr/bin/env node

import { compressAudioIfNeeded } from './compress-audio.js';

// Test compression with a sample file
async function test() {
  const testFile = process.argv[2];
  
  if (!testFile) {
    console.log('Usage: node test-compress.js <audio-file>');
    console.log('\nThis will test audio compression for the specified file.');
    console.log('WAV files will be converted to MP3.');
    console.log('Large files (>50MB) will be compressed.');
    process.exit(1);
  }
  
  console.log('Testing compression for:', testFile);
  console.log('---');
  
  try {
    const result = await compressAudioIfNeeded(testFile, 50);
    console.log('\nResult:', JSON.stringify(result, null, 2));
    
    if (result.compressed) {
      console.log(`\n✅ File was compressed successfully!`);
      console.log(`   Original: ${result.originalSize.toFixed(2)}MB`);
      console.log(`   Compressed: ${result.compressedSize.toFixed(2)}MB`);
      console.log(`   Reduction: ${result.compressionRatio.toFixed(1)}%`);
      console.log(`   New file: ${result.path}`);
    } else {
      console.log('\n✅ File does not need compression');
    }
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    process.exit(1);
  }
}

test();