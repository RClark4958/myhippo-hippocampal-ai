#!/usr/bin/env node

import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';

const execAsync = promisify(exec);

/**
 * Split the large MP3 file that's already uploaded but failing
 */
async function splitLargeMP3(filePath, chunkMinutes = 20) {
  try {
    const stats = await fs.stat(filePath);
    const fileSizeMB = stats.size / (1024 * 1024);
    const ext = path.extname(filePath);
    const dir = path.dirname(filePath);
    const basename = path.basename(filePath, ext);
    
    console.log(`File: ${path.basename(filePath)}`);
    console.log(`Size: ${fileSizeMB.toFixed(2)}MB`);
    console.log(`Will split into ${chunkMinutes}-minute chunks`);
    console.log('---');
    
    // Create output pattern
    const outputPattern = path.join(dir, `${basename}_part%03d${ext}`);
    
    // Run ffmpeg to split without re-encoding (fast)
    const command = `ffmpeg -i "${filePath}" -f segment -segment_time ${chunkMinutes * 60} -c copy "${outputPattern}" -y`;
    
    console.log('Splitting file...');
    const { stdout, stderr } = await execAsync(command);
    
    // Find created chunks
    const files = await fs.readdir(dir);
    const chunks = files.filter(f => f.startsWith(`${basename}_part`) && f.endsWith(ext));
    chunks.sort(); // Sort to ensure correct order
    
    console.log(`\n✅ Created ${chunks.length} chunks:`);
    
    // Show chunk details
    for (const chunk of chunks) {
      const chunkPath = path.join(dir, chunk);
      const chunkStats = await fs.stat(chunkPath);
      const chunkSizeMB = chunkStats.size / (1024 * 1024);
      console.log(`  - ${chunk}: ${chunkSizeMB.toFixed(2)}MB`);
    }
    
    // Calculate estimated duration
    const estimatedTotalMinutes = chunks.length * chunkMinutes;
    console.log(`\nEstimated total duration: ~${estimatedTotalMinutes} minutes`);
    
    // Ask about deleting original
    console.log(`\nOriginal file: ${filePath}`);
    console.log('The chunks are ready to be uploaded.');
    console.log('You can delete the original large file after verifying the chunks.');
    
    return {
      success: true,
      chunks: chunks.map(f => path.join(dir, f)),
      originalSize: fileSizeMB,
      chunkCount: chunks.length
    };
    
  } catch (error) {
    console.error('Error splitting file:', error.message);
    return { success: false, error: error.message };
  }
}

// Main execution
const filePath = process.argv[2];
const chunkMinutes = parseInt(process.argv[3]) || 20;

if (!filePath) {
  console.log('Usage: node split-large-file.js <audio-file> [chunk-minutes]');
  console.log('\nExample:');
  console.log('  node split-large-file.js /path/to/large.mp3 20');
  console.log('\nThis will split the file into 20-minute chunks (default).');
  process.exit(1);
}

splitLargeMP3(filePath, chunkMinutes).then(result => {
  if (result.success) {
    console.log('\n✅ Splitting complete!');
    console.log('Next steps:');
    console.log('1. Upload the chunk files with the uploader');
    console.log('2. Each chunk will be transcribed separately');
    console.log('3. Delete the original large file when done');
  } else {
    console.error('\n❌ Splitting failed:', result.error);
    process.exit(1);
  }
});