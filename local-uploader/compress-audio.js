#!/usr/bin/env node

import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';

const execAsync = promisify(exec);

/**
 * Compress audio file to MP3 if it's too large or in WAV format
 */
export async function compressAudioIfNeeded(filePath, maxSizeMB = 50) {
  try {
    const stats = await fs.stat(filePath);
    const fileSizeMB = stats.size / (1024 * 1024);
    const ext = path.extname(filePath).toLowerCase();
    
    console.log(`File: ${path.basename(filePath)}, Size: ${fileSizeMB.toFixed(2)}MB, Format: ${ext}`);
    
    // Check if file needs processing
    const needsCompression = ext === '.wav';
    const needsSplitting = fileSizeMB > maxSizeMB;
    
    if (!needsCompression && !needsSplitting) {
      console.log('No processing needed');
      return { compressed: false, path: filePath, originalSize: fileSizeMB };
    }
    
    // If file is too large (even as MP3), split it instead of compressing more
    if (ext === '.mp3' && fileSizeMB > maxSizeMB) {
      console.log(`MP3 file is ${fileSizeMB.toFixed(2)}MB - will split into chunks`);
      return await splitAudioFile(filePath, 20); // Split into 20-minute chunks
    }
    
    // Determine output path
    const dir = path.dirname(filePath);
    const basename = path.basename(filePath, ext);
    const outputPath = path.join(dir, `${basename}.mp3`);
    
    // Determine bitrate based on content and size
    let bitrate = '128k'; // Default for good quality
    if (fileSizeMB > 100) {
      bitrate = '64k'; // Lower bitrate for very large files
    } else if (fileSizeMB > 200) {
      bitrate = '32k'; // Even lower for huge files
    }
    
    console.log(`Compressing ${ext} to MP3 with bitrate ${bitrate}...`);
    
    // Run ffmpeg compression
    const command = `ffmpeg -i "${filePath}" -codec:a libmp3lame -b:a ${bitrate} -ar 16000 "${outputPath}" -y`;
    
    try {
      const { stdout, stderr } = await execAsync(command);
      console.log('Compression complete');
      
      // Check new file size
      const newStats = await fs.stat(outputPath);
      const newSizeMB = newStats.size / (1024 * 1024);
      
      console.log(`Compressed from ${fileSizeMB.toFixed(2)}MB to ${newSizeMB.toFixed(2)}MB (${((1 - newSizeMB/fileSizeMB) * 100).toFixed(1)}% reduction)`);
      
      // Delete original WAV if compression successful
      if (ext === '.wav') {
        await fs.unlink(filePath);
        console.log('Original WAV file deleted');
      }
      
      return {
        compressed: true,
        path: outputPath,
        originalSize: fileSizeMB,
        compressedSize: newSizeMB,
        compressionRatio: (1 - newSizeMB/fileSizeMB) * 100
      };
      
    } catch (error) {
      console.error('FFmpeg error:', error.message);
      throw new Error(`Compression failed: ${error.message}`);
    }
    
  } catch (error) {
    console.error('Error in compression:', error);
    throw error;
  }
}

/**
 * Split large audio file into chunks
 */
export async function splitAudioFile(filePath, chunkMinutes = 10) {
  try {
    const stats = await fs.stat(filePath);
    const fileSizeMB = stats.size / (1024 * 1024);
    const ext = path.extname(filePath);
    const dir = path.dirname(filePath);
    const basename = path.basename(filePath, ext);
    
    console.log(`Splitting ${path.basename(filePath)} into ${chunkMinutes}-minute chunks...`);
    
    // Create output pattern
    const outputPattern = path.join(dir, `${basename}_part%03d${ext}`);
    
    // Run ffmpeg to split
    const command = `ffmpeg -i "${filePath}" -f segment -segment_time ${chunkMinutes * 60} -c copy "${outputPattern}" -y`;
    
    const { stdout, stderr } = await execAsync(command);
    
    // Find created chunks
    const files = await fs.readdir(dir);
    const chunks = files.filter(f => f.startsWith(`${basename}_part`) && f.endsWith(ext));
    
    console.log(`Created ${chunks.length} chunks`);
    
    // Delete original if splitting successful
    if (chunks.length > 0) {
      await fs.unlink(filePath);
      console.log('Original file deleted');
    }
    
    return {
      split: true,
      chunks: chunks.map(f => path.join(dir, f)),
      originalSize: fileSizeMB,
      chunkCount: chunks.length
    };
    
  } catch (error) {
    console.error('Error splitting file:', error);
    throw error;
  }
}

/**
 * Process audio file with smart compression/splitting
 */
export async function processAudioFile(filePath, options = {}) {
  const {
    maxSizeMB = 50,
    preferSplit = false,
    chunkMinutes = 10
  } = options;
  
  const stats = await fs.stat(filePath);
  const fileSizeMB = stats.size / (1024 * 1024);
  const ext = path.extname(filePath).toLowerCase();
  
  // For WAV files or files over max size
  if (ext === '.wav' || fileSizeMB > maxSizeMB) {
    if (preferSplit && fileSizeMB > maxSizeMB * 2) {
      // Split if file is very large and splitting is preferred
      return await splitAudioFile(filePath, chunkMinutes);
    } else {
      // Otherwise compress
      return await compressAudioIfNeeded(filePath, maxSizeMB);
    }
  }
  
  return { processed: false, path: filePath };
}

// If run directly
if (import.meta.url === `file://${process.argv[1]}`) {
  const filePath = process.argv[2];
  if (!filePath) {
    console.error('Usage: node compress-audio.js <audio-file>');
    process.exit(1);
  }
  
  processAudioFile(filePath, {
    maxSizeMB: 50,
    preferSplit: false
  }).then(result => {
    console.log('Result:', result);
  }).catch(error => {
    console.error('Error:', error);
    process.exit(1);
  });
}