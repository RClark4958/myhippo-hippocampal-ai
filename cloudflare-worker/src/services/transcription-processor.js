import { uuidv4 } from '../handlers/utils';

class TranscriptionProcessor {
  constructor(env) {
    this.env = env;
  }

  async processNewTranscription(jobId, transcriptionData) {
    try {
      const { transcriptionResult, audioKey, metadata, conversationType, extractedMetadata } = transcriptionData;
      
      // Extract the full transcript text
      const fullText = this.extractFullText(transcriptionResult);
      
      // Extract entities and topics with enhanced analysis
      const entities = await this.extractEntities(transcriptionResult);
      const topics = extractedMetadata?.mainTopics || await this.extractTopics(fullText);
      
      // Create chunks for vector embedding
      const chunks = this.createChunks(transcriptionResult);
      
      // Generate embeddings for each chunk with enhanced context
      const embeddedChunks = await this.generateEmbeddings(chunks, jobId, conversationType, extractedMetadata);
      
      // Store in vector database
      await this.storeInVectorDB(embeddedChunks);
      
      // Store metadata in D1 with enhanced information
      await this.storeCatalogEntry(jobId, {
        audioKey,
        fullText,
        entities,
        topics,
        metadata,
        chunkCount: chunks.length,
        conversationType,
        extractedMetadata
      });
      
      return {
        success: true,
        jobId,
        topics,
        entities,
        chunkCount: chunks.length,
        conversationType
      };
    } catch (error) {
      console.error(`Error processing transcription ${jobId}:`, error);
      throw error;
    }
  }

  extractFullText(transcriptionResult) {
    const channel = transcriptionResult.results?.channels?.[0];
    const alternatives = channel?.alternatives?.[0];
    return alternatives?.transcript || '';
  }

  async extractEntities(transcriptionResult) {
    const entities = {
      people: new Set(),
      places: new Set(),
      organizations: new Set(),
      dates: new Set(),
      topics: new Set()
    };

    // Extract from Deepgram's entity detection if available
    if (transcriptionResult.results?.entities) {
      transcriptionResult.results.entities.forEach(entity => {
        const type = entity.entity_type?.toLowerCase();
        const value = entity.value;
        
        if (type === 'person') entities.people.add(value);
        else if (type === 'location' || type === 'place') entities.places.add(value);
        else if (type === 'organization') entities.organizations.add(value);
        else if (type === 'date' || type === 'time') entities.dates.add(value);
      });
    }

    // Extract from intents if available
    if (transcriptionResult.results?.intents) {
      transcriptionResult.results.intents.forEach(intent => {
        entities.topics.add(intent.intent);
      });
    }

    return {
      people: Array.from(entities.people),
      places: Array.from(entities.places),
      organizations: Array.from(entities.organizations),
      dates: Array.from(entities.dates),
      topics: Array.from(entities.topics)
    };
  }

  async extractTopics(fullText) {
    // Use LLM for intelligent topic extraction
    const prompt = `Extract the main topics from this conversation. List 5-10 key topics or themes.

Text: ${fullText.substring(0, 3000)}

Main topics (one per line):`;
    
    try {
      const response = await this.env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
        prompt,
        max_tokens: 150,
        temperature: 0.4
      });
      
      if (response.response) {
        const topics = response.response
          .split('\n')
          .filter(line => line.trim().length > 2)
          .map(line => line.replace(/^[\d.\-*]\s*/, '').trim())
          .slice(0, 10);
        
        if (topics.length > 0) {
          return topics;
        }
      }
    } catch (error) {
      console.error('Error extracting topics with LLM:', error);
    }
    
    // Fallback to frequency-based extraction
    const words = fullText.toLowerCase().split(/\s+/);
    const wordFreq = {};
    
    // Count word frequencies (excluding common words)
    const stopWords = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'been', 'be', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'must', 'can', 'this', 'that', 'these', 'those', 'i', 'you', 'he', 'she', 'it', 'we', 'they', 'what', 'which', 'who', 'when', 'where', 'why', 'how', 'all', 'each', 'every', 'both', 'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 'um', 'uh', 'like', 'just', 'yeah', 'okay', 'right', 'well', 'know', 'think', 'going', 'want', 'need', 'said', 'say', 'got', 'go', 'get', 'make', 'made', 'come', 'came', 'take', 'took', 'see', 'saw', 'look', 'looking']);
    
    words.forEach(word => {
      if (word.length > 3 && !stopWords.has(word)) {
        wordFreq[word] = (wordFreq[word] || 0) + 1;
      }
    });
    
    // Get top topics
    const topics = Object.entries(wordFreq)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 10)
      .map(([word]) => word);
    
    return topics;
  }

  createChunks(transcriptionResult) {
    const chunks = [];
    const channel = transcriptionResult.results?.channels?.[0];
    const alternatives = channel?.alternatives?.[0];
    
    if (alternatives?.paragraphs?.paragraphs) {
      // Use paragraphs if available
      alternatives.paragraphs.paragraphs.forEach((paragraph, index) => {
        chunks.push({
          id: uuidv4(),
          text: paragraph.sentences.map(s => s.text).join(' '),
          type: 'paragraph',
          index,
          startTime: paragraph.start,
          endTime: paragraph.end,
          speakerCount: paragraph.num_words || 0
        });
      });
    } else if (alternatives?.words) {
      // Fallback to chunking by word count
      const words = alternatives.words;
      const chunkSize = 100; // words per chunk
      
      for (let i = 0; i < words.length; i += chunkSize) {
        const chunkWords = words.slice(i, Math.min(i + chunkSize, words.length));
        chunks.push({
          id: uuidv4(),
          text: chunkWords.map(w => w.word).join(' '),
          type: 'word_chunk',
          index: Math.floor(i / chunkSize),
          startTime: chunkWords[0]?.start || 0,
          endTime: chunkWords[chunkWords.length - 1]?.end || 0,
          wordCount: chunkWords.length
        });
      }
    }
    
    return chunks;
  }

  async generateEmbeddings(chunks, jobId, conversationType = null, extractedMetadata = null) {
    const embeddedChunks = [];
    
    // Use Cloudflare AI for embeddings with enhanced context
    for (const chunk of chunks) {
      try {
        // Enhance chunk text with contextual information
        const enhancedText = this.enhanceChunkText(chunk.text, conversationType, extractedMetadata);
        
        const embedding = await this.env.AI.run('@cf/baai/bge-base-en-v1.5', {
          text: enhancedText
        });
        
        embeddedChunks.push({
          id: chunk.id,
          values: embedding.data[0],
          metadata: {
            jobId,
            text: chunk.text,
            type: chunk.type,
            index: chunk.index,
            startTime: chunk.startTime,
            endTime: chunk.endTime,
            conversationType,
            // Add enriched metadata if available
            ...(extractedMetadata && {
              mainTopics: extractedMetadata.mainTopics?.slice(0, 5),
              hasActionItems: extractedMetadata.actionItems?.length > 0,
              hasDecisions: extractedMetadata.decisions?.length > 0
            })
          }
        });
      } catch (error) {
        console.error(`Error generating embedding for chunk ${chunk.id}:`, error);
      }
    }
    
    return embeddedChunks;
  }

  enhanceChunkText(text, conversationType, metadata) {
    const enhancements = [];
    
    if (conversationType) {
      enhancements.push(`Type: ${conversationType}`);
    }
    
    if (metadata?.mainTopics?.length > 0) {
      enhancements.push(`Topics: ${metadata.mainTopics.slice(0, 3).join(', ')}`);
    }
    
    if (enhancements.length > 0) {
      return `${text}. Context: ${enhancements.join('. ')}`;
    }
    
    return text;
  }

  async storeInVectorDB(embeddedChunks) {
    // Store in Cloudflare Vectorize
    if (this.env.VECTOR_INDEX) {
      const vectors = embeddedChunks.map(chunk => ({
        id: chunk.id,
        values: chunk.values,
        metadata: chunk.metadata
      }));
      
      await this.env.VECTOR_INDEX.upsert(vectors);
    }
  }

  async storeCatalogEntry(jobId, data) {
    const { audioKey, fullText, entities, topics, metadata, chunkCount } = data;
    
    // Store main catalog entry
    await this.env.DB.prepare(`
      INSERT INTO transcription_catalog (
        id, job_id, audio_key, full_text, 
        entities, topics, chunk_count, 
        duration_seconds, word_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `).bind(
      uuidv4(),
      jobId,
      audioKey,
      fullText.substring(0, 5000), // Store first 5000 chars for preview
      JSON.stringify(entities),
      JSON.stringify(topics),
      chunkCount,
      metadata.duration,
      metadata.wordCount
    ).run();
    
    // Store individual topics for easier querying
    for (const topic of topics) {
      await this.env.DB.prepare(`
        INSERT INTO transcription_topics (id, job_id, topic)
        VALUES (?, ?, ?)
      `).bind(uuidv4(), jobId, topic).run();
    }
    
    // Store entities for relationship mapping
    for (const person of entities.people || []) {
      await this.env.DB.prepare(`
        INSERT INTO transcription_entities (id, job_id, entity_type, entity_value)
        VALUES (?, ?, 'person', ?)
      `).bind(uuidv4(), jobId, person).run();
    }
    
    for (const place of entities.places || []) {
      await this.env.DB.prepare(`
        INSERT INTO transcription_entities (id, job_id, entity_type, entity_value)
        VALUES (?, ?, 'place', ?)
      `).bind(uuidv4(), jobId, place).run();
    }
  }

  async searchTranscriptions(query, limit = 10) {
    // Enhance query with context expansion for better semantic matching
    const expandedQuery = await this.expandQueryWithContext(query);
    
    // Generate embedding for enhanced query
    const queryEmbedding = await this.env.AI.run('@cf/baai/bge-base-en-v1.5', {
      text: expandedQuery
    });
    
    // Search vector database with increased limit for better filtering
    const results = await this.env.VECTOR_INDEX.query(queryEmbedding.data[0], {
      topK: limit * 2, // Get more results for better filtering
      returnMetadata: true
    });
    
    // Enhance results with full context and metadata
    const enhancedResults = [];
    const jobIds = [...new Set(results.matches.map(r => r.metadata.jobId))];
    
    // Batch fetch job data for efficiency
    const jobDataMap = await this.batchFetchJobData(jobIds);
    
    for (const result of results.matches) {
      const jobData = jobDataMap[result.metadata.jobId];
      
      if (jobData) {
        // Calculate enhanced relevance score based on multiple factors
        const enhancedScore = this.calculateEnhancedRelevance(result, jobData, query);
        
        enhancedResults.push({
          ...result,
          jobData,
          relevanceScore: enhancedScore,
          metadata: {
            ...result.metadata,
            conversationType: jobData.conversation_type,
            insights: jobData.insights_json ? JSON.parse(jobData.insights_json) : null,
            extractedMetadata: jobData.metadata_json ? JSON.parse(jobData.metadata_json) : null
          }
        });
      }
    }
    
    // Sort by enhanced relevance and return top results
    return enhancedResults
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, limit);
  }

  async expandQueryWithContext(query) {
    // Use LLM to expand query with related terms and concepts
    const prompt = `Expand this search query with related terms and concepts to improve semantic search. 
Keep the original query and add relevant synonyms and related concepts.

Original query: "${query}"

Expanded query (keep it concise):`;
    
    try {
      const response = await this.env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
        prompt,
        max_tokens: 100,
        temperature: 0.3
      });
      
      return response.response || query;
    } catch (error) {
      console.error('Error expanding query:', error);
      return query;
    }
  }

  async batchFetchJobData(jobIds) {
    if (jobIds.length === 0) return {};
    
    const jobDataMap = {};
    
    // Fetch all job data in one query
    const results = await this.env.DB.prepare(`
      SELECT tc.*, tj.created_at as recording_date,
             tc.conversation_type, tc.metadata_json, tc.insights_json,
             tc.participants_count, tc.duration_seconds, tc.word_count
      FROM transcription_catalog tc
      JOIN transcription_jobs tj ON tc.job_id = tj.id
      WHERE tc.job_id IN (${jobIds.map(() => '?').join(',')})
    `).bind(...jobIds).all();
    
    (results.results || []).forEach(job => {
      jobDataMap[job.job_id] = job;
    });
    
    return jobDataMap;
  }

  calculateEnhancedRelevance(result, jobData, query) {
    let score = result.score || 0.5;
    
    // Boost for exact phrase matches in text
    const text = result.metadata.text?.toLowerCase() || '';
    const queryLower = query.toLowerCase();
    if (text.includes(queryLower)) {
      score += 0.15;
    }
    
    // Boost for important chunks (action items, decisions)
    if (result.metadata.containsActionItem) score += 0.1;
    if (result.metadata.containsDecision) score += 0.1;
    
    // Boost based on chunk importance
    if (result.metadata.importance) {
      score += result.metadata.importance * 0.1;
    }
    
    // Boost for temporal relevance (prefer beginning/end for summaries)
    if (query.includes('summary') || query.includes('overview')) {
      if (result.metadata.temporalPosition === 'beginning') score += 0.05;
      if (result.metadata.temporalPosition === 'end') score += 0.05;
    }
    
    // Boost for topic relevance
    if (result.metadata.relatedTopics?.length > 0) {
      const topicMatch = result.metadata.relatedTopics.some(topic => 
        queryLower.includes(topic.toLowerCase())
      );
      if (topicMatch) score += 0.1;
    }
    
    return Math.min(score, 1.0);
  }
}

export default TranscriptionProcessor;