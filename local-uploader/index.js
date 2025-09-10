import { S3Client, HeadObjectCommand } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import chokidar from 'chokidar';
import dotenv from 'dotenv';
import { promises as fs } from 'fs';
import path from 'path';
import winston from 'winston';
import PQueue from 'p-queue';
import crypto from 'crypto';
import { compressAudioIfNeeded } from './compress-audio.js';

dotenv.config();

// Configure logger
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    }),
    new winston.transports.File({ filename: 'uploader.log' })
  ]
});

// Configure S3 client for Cloudflare R2
const s3Client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

// Upload queue to control concurrency
const uploadQueue = new PQueue({ 
  concurrency: parseInt(process.env.UPLOAD_CONCURRENCY || '3') 
});

// Track processed files to avoid duplicates
const processedFiles = new Set();

async function loadProcessedFiles() {
  try {
    const data = await fs.readFile('.processed_files', 'utf8');
    data.split('\n').filter(f => f).forEach(f => processedFiles.add(f));
    logger.info(`Loaded ${processedFiles.size} processed files`);
  } catch (error) {
    logger.info('No processed files history found, starting fresh');
  }
}

async function saveProcessedFile(filePath) {
  processedFiles.add(filePath);
  await fs.appendFile('.processed_files', filePath + '\n');
}

async function calculateFileHash(filePath) {
  const hash = crypto.createHash('sha256');
  const stream = await fs.readFile(filePath);
  hash.update(stream);
  return hash.digest('hex');
}

async function uploadFile(filePath) {
  const startTime = Date.now();
  let actualFilePath = filePath;
  let fileName = path.basename(filePath);  // Define fileName early
  
  try {
    // Check if file needs compression (WAV files or files > 50MB)
    const stats = await fs.stat(filePath);
    const fileSizeMB = stats.size / (1024 * 1024);
    const ext = path.extname(filePath).toLowerCase();
    
    if (ext === '.wav' || fileSizeMB > 50) {
      logger.info(`File needs compression: ${fileName} (${fileSizeMB.toFixed(2)}MB)`);
      
      try {
        const compressionResult = await compressAudioIfNeeded(filePath, 50);
        
        // Check if file was split into chunks
        if (compressionResult.split) {
          logger.info(`File split into ${compressionResult.chunkCount} chunks`);
          
          // Upload each chunk separately
          for (const chunkPath of compressionResult.chunks) {
            logger.info(`Queueing chunk for upload: ${path.basename(chunkPath)}`);
            // Add to queue to avoid blocking
            uploadQueue.add(() => uploadFile(chunkPath));
          }
          
          // Mark original file as processed
          await saveProcessedFile(filePath);
          
          // Delete original large file
          await fs.unlink(filePath);
          logger.info(`Deleted original large file: ${fileName}`);
          
          return; // Exit early since chunks are being processed separately
        }
        
        if (compressionResult.compressed) {
          actualFilePath = compressionResult.path;
          fileName = path.basename(actualFilePath);  // Update fileName after compression
          logger.info(`Compressed to: ${fileName} (${compressionResult.compressedSize.toFixed(2)}MB, ${compressionResult.compressionRatio.toFixed(1)}% reduction)`);
          
          // Check if compressed file is still too large
          if (compressionResult.compressedSize > 50) {
            logger.info(`Compressed file is still ${compressionResult.compressedSize.toFixed(2)}MB - splitting into chunks`);
            
            // Import splitAudioFile function
            const { splitAudioFile } = await import('./compress-audio.js');
            const splitResult = await splitAudioFile(actualFilePath, 20);
            
            if (splitResult.split) {
              logger.info(`File split into ${splitResult.chunkCount} chunks`);
              
              // Upload each chunk separately
              for (const chunkPath of splitResult.chunks) {
                logger.info(`Queueing chunk for upload: ${path.basename(chunkPath)}`);
                uploadQueue.add(() => uploadFile(chunkPath));
              }
              
              // Mark original file as processed
              await saveProcessedFile(filePath);
              
              // The compressed file was already deleted by splitAudioFile
              logger.info(`Compressed file was deleted after splitting: ${fileName}`);
              
              // Delete original WAV if it's different from the compressed file
              if (actualFilePath !== filePath && await fs.access(filePath).then(() => true).catch(() => false)) {
                await fs.unlink(filePath);
                logger.info(`Deleted original WAV file: ${path.basename(filePath)}`);
              }
              
              return; // Exit early since chunks are being processed separately
            }
          }
        }
      } catch (compressionError) {
        logger.error(`Compression/splitting failed for ${fileName}:`, compressionError);
        throw compressionError; // Don't try to continue if splitting failed
      }
    }
    
    const fileStats = await fs.stat(actualFilePath);
    
    // Calculate file hash for deduplication
    const fileHash = await calculateFileHash(actualFilePath);
    
    // Sanitize filename for HTTP headers (remove non-ASCII characters)
    const sanitizedFileName = fileName.replace(/[^\x00-\x7F]/g, '-');
    
    // Sanitize the local path for HTTP headers as well
    const sanitizedPath = actualFilePath.replace(/[^\x00-\x7F]/g, '-');
    
    // Create metadata for the upload
    const metadata = {
      'original-filename': sanitizedFileName,
      'upload-timestamp': new Date().toISOString(),
      'file-size': fileStats.size.toString(),
      'file-hash': fileHash,
      'local-path': sanitizedPath
    };
    
    // Generate S3 key with date organization - also sanitize the key
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const safeFileName = fileName.replace(/[^\x00-\x7F]/g, '-').replace(/&/g, 'and');
    let key = `audio/${year}/${month}/${day}/${safeFileName}`;
    
    // Check if file already exists in R2
    try {
      const headCommand = new HeadObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME,
        Key: key
      });
      const existing = await s3Client.send(headCommand);
      
      // If file exists with same hash, skip upload
      if (existing.Metadata && existing.Metadata['file-hash'] === fileHash) {
        logger.info(`File ${fileName} already exists in R2 with same content, skipping upload`);
        await saveProcessedFile(filePath);
        
        // Move to processed directory
        if (process.env.PROCESSED_DIRECTORY) {
          const processedPath = path.join(
            process.env.PROCESSED_DIRECTORY, 
            fileName
          );
          // Move the actual file that was uploaded (could be compressed version)
          await fs.rename(actualFilePath, processedPath);
          logger.info(`Moved ${fileName} to processed directory`);
          
          // If we compressed the file and it's different from original, clean up original
          if (actualFilePath !== filePath && await fs.access(filePath).then(() => true).catch(() => false)) {
            await fs.unlink(filePath);
            logger.info(`Deleted original WAV file: ${path.basename(filePath)}`);
          }
        }
        return;
      } else {
        // File exists but content is different, append timestamp to make unique
        const timestamp = Date.now();
        const nameParts = safeFileName.split('.');
        const extension = nameParts.pop();
        const baseName = nameParts.join('.');
        key = `audio/${year}/${month}/${day}/${baseName}_${timestamp}.${extension}`;
        logger.info(`File ${fileName} exists with different content, uploading as ${key.split('/').pop()}`);
      }
    } catch (error) {
      // File doesn't exist, proceed with upload
      if (error.name !== 'NotFound') {
        logger.debug(`Head object check: ${error.message}`);
      }
    }
    
    logger.info(`Uploading ${fileName} to R2...`);
    
    // Use multipart upload for large files
    const fileStream = await fs.readFile(actualFilePath);
    const upload = new Upload({
      client: s3Client,
      params: {
        Bucket: process.env.R2_BUCKET_NAME,
        Key: key,
        Body: fileStream,
        Metadata: metadata,
        ContentType: 'audio/mpeg', // Adjust based on your audio format
      },
    });
    
    upload.on('httpUploadProgress', (progress) => {
      const percentage = Math.round((progress.loaded / progress.total) * 100);
      logger.debug(`Upload progress for ${fileName}: ${percentage}%`);
    });
    
    await upload.done();
    
    const duration = Date.now() - startTime;
    logger.info(`Successfully uploaded ${fileName} in ${duration}ms`);
    
    // R2 event notifications will trigger transcription automatically
    // No need for manual API trigger
    
    // Mark file as processed
    await saveProcessedFile(filePath);
    
    // Move file to processed directory if configured
    if (process.env.PROCESSED_DIRECTORY) {
      const processedPath = path.join(
        process.env.PROCESSED_DIRECTORY, 
        fileName
      );
      // Move the actual file that was uploaded (could be compressed version)
      await fs.rename(actualFilePath, processedPath);
      logger.info(`Moved ${fileName} to processed directory`);
      
      // If we compressed the file and it's different from original, clean up original
      if (actualFilePath !== filePath && await fs.access(filePath).then(() => true).catch(() => false)) {
        await fs.unlink(filePath);
        logger.info(`Deleted original WAV file: ${path.basename(filePath)}`);
      }
    }
    
  } catch (error) {
    logger.error(`Failed to upload ${fileName}:`, error);
    throw error;
  }
}

async function processExistingFiles() {
  const watchDir = process.env.WATCH_DIRECTORY;
  
  try {
    const files = await fs.readdir(watchDir);
    const audioFiles = files.filter(f => 
      /\.(mp3|wav|m4a|aac|ogg|flac|wma|opus)$/i.test(f)
    );
    
    logger.info(`Found ${audioFiles.length} existing audio files`);
    
    for (const file of audioFiles) {
      const filePath = path.join(watchDir, file);
      if (!processedFiles.has(filePath)) {
        uploadQueue.add(() => uploadFile(filePath));
      }
    }
  } catch (error) {
    logger.error('Error processing existing files:', error);
  }
}

async function main() {
  logger.info('MyHippo Audio Uploader starting...');
  
  // Validate configuration
  const requiredEnvVars = [
    'R2_ACCOUNT_ID', 
    'R2_ACCESS_KEY_ID', 
    'R2_SECRET_ACCESS_KEY',
    'R2_BUCKET_NAME',
    'WATCH_DIRECTORY'
  ];
  
  for (const envVar of requiredEnvVars) {
    if (!process.env[envVar]) {
      logger.error(`Missing required environment variable: ${envVar}`);
      process.exit(1);
    }
  }
  
  // Create processed directory if it doesn't exist
  if (process.env.PROCESSED_DIRECTORY) {
    await fs.mkdir(process.env.PROCESSED_DIRECTORY, { recursive: true });
  }
  
  // Load previously processed files
  await loadProcessedFiles();
  
  // Process any existing files
  await processExistingFiles();
  
  // Set up file watcher
  const watcher = chokidar.watch(process.env.WATCH_DIRECTORY, {
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 2000,
      pollInterval: 100
    },
  });
  
  watcher.on('add', async (filePath) => {
    const ext = path.extname(filePath).toLowerCase();
    const audioExtensions = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.wma', '.opus'];
    
    if (audioExtensions.includes(ext) && !processedFiles.has(filePath)) {
      logger.info(`New audio file detected: ${path.basename(filePath)}`);
      uploadQueue.add(() => uploadFile(filePath));
    }
  });
  
  watcher.on('error', error => {
    logger.error('Watcher error:', error);
  });
  
  logger.info(`Watching for audio files in: ${process.env.WATCH_DIRECTORY}`);
  logger.info(`Upload queue concurrency: ${process.env.UPLOAD_CONCURRENCY || 3}`);
  
  // Handle graceful shutdown
  process.on('SIGINT', async () => {
    logger.info('Shutting down gracefully...');
    await watcher.close();
    await uploadQueue.onIdle();
    process.exit(0);
  });
}

// Start the uploader
main().catch(error => {
  logger.error('Fatal error:', error);
  process.exit(1);
});