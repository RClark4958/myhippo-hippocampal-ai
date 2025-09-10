import { uuidv4 } from '../handlers/utils';

/**
 * Advanced LLM-powered conversation analyzer using Deepgram's rich output
 */
class AdvancedConversationAnalyzer {
  constructor(env) {
    this.env = env;
  }

  /**
   * Main analysis entry point - orchestrates all analysis types
   */
  async analyzeTranscription(jobId, transcriptionData) {
    const { transcriptionResult, audioKey, metadata, deepgramSummary, searchResults } = transcriptionData;
    
    console.log(`Starting advanced analysis for job ${jobId}`);
    
    // Extract all Deepgram-provided data
    const deepgramData = this.extractDeepgramData(transcriptionResult);
    
    // Determine conversation type using LLM
    const conversationType = await this.classifyConversationWithLLM(deepgramData);
    
    // Extract comprehensive metadata
    const extractedMetadata = await this.extractComprehensiveMetadata(deepgramData, conversationType);
    
    // Generate advanced insights with Deepgram summary
    const insights = await this.generateAdvancedInsights(deepgramData, conversationType, extractedMetadata, deepgramSummary, searchResults);
    
    // Create semantic chunks with enhanced context
    const semanticChunks = await this.createSemanticChunks(deepgramData, conversationType, extractedMetadata);
    
    // Generate embeddings for all chunks with enriched metadata
    const embeddedChunks = await this.generateEmbeddings(semanticChunks, jobId, conversationType, extractedMetadata);
    
    // Store everything in the database
    await this.storeAnalysis(jobId, {
      deepgramData,
      conversationType,
      extractedMetadata,
      insights,
      embeddedChunks,
      audioKey
    });
    
    return {
      jobId,
      conversationType,
      metadata: extractedMetadata,
      insights,
      chunkCount: embeddedChunks.length,
      success: true
    };
  }

  /**
   * Extract all useful data from Deepgram response
   */
  extractDeepgramData(transcriptionResult) {
    const channel = transcriptionResult.results?.channels?.[0];
    const alternatives = channel?.alternatives?.[0];
    
    return {
      transcript: alternatives?.transcript || '',
      words: alternatives?.words || [],
      paragraphs: alternatives?.paragraphs?.paragraphs || [],
      entities: transcriptionResult.results?.entities || [],
      topics: transcriptionResult.results?.topics?.segments || [],
      intents: transcriptionResult.results?.intents?.segments || [],
      sentiments: transcriptionResult.results?.sentiments || {},
      utterances: transcriptionResult.results?.utterances || [],
      speakerCount: transcriptionResult.results?.speaker_labels?.speakers || 1,
      metadata: transcriptionResult.metadata || {},
      duration: transcriptionResult.metadata?.duration || 0
    };
  }

  /**
   * Use LLM to classify conversation type based on content
   */
  async classifyConversationWithLLM(deepgramData) {
    const { transcript, topics, intents, speakerCount } = deepgramData;
    
    // Prepare context for LLM
    const topicsList = topics.map(t => t.topics?.map(topic => topic.topic).join(', ')).join('; ');
    const intentsList = intents.map(i => i.intents?.map(intent => intent.intent).join(', ')).join('; ');
    
    const prompt = `Analyze this conversation and classify it into ONE of these categories:
- meeting (formal or informal meeting with agenda/discussion points)
- medical_consultation (medical visit, health discussion)  
- personal_note (solo recording, thoughts, reminders)
- phone_call (telephone conversation)
- casual_conversation (informal chat)
- interview (Q&A format)
- lecture (educational content)
- brainstorming (idea generation session)

Context:
- Speakers: ${speakerCount}
- Topics detected: ${topicsList || 'none'}
- Intents detected: ${intentsList || 'none'}
- Transcript sample (first 500 chars): ${transcript.substring(0, 500)}

Classification (respond with just the category name):`;

    try {
      // Use 70B model for classification as it's a critical decision
      const response = await this.env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
        prompt,
        max_tokens: 20,
        temperature: 0.3,
        top_p: 0.9
      });
      
      const classification = response.response?.toLowerCase().trim().split('\n')[0];
      
      // Validate classification
      const validTypes = ['meeting', 'medical_consultation', 'personal_note', 'phone_call', 
                         'casual_conversation', 'interview', 'lecture', 'brainstorming'];
      
      return validTypes.includes(classification) ? classification : 'conversation';
    } catch (error) {
      console.error('LLM classification error:', error);
      return this.fallbackClassification(deepgramData);
    }
  }

  /**
   * Fallback classification based on heuristics
   */
  fallbackClassification(deepgramData) {
    const { transcript, speakerCount } = deepgramData;
    const lowerTranscript = transcript.toLowerCase();
    
    if (lowerTranscript.includes('patient') || lowerTranscript.includes('diagnosis')) {
      return 'medical_consultation';
    }
    if (speakerCount === 1) return 'personal_note';
    if (lowerTranscript.includes('meeting') || lowerTranscript.includes('agenda')) {
      return 'meeting';
    }
    return 'conversation';
  }

  /**
   * Extract comprehensive metadata using LLM
   */
  async extractComprehensiveMetadata(deepgramData, conversationType) {
    const metadata = {
      participants: await this.extractParticipants(deepgramData),
      actionItems: [],
      decisions: [],
      keyPoints: [],
      questions: [],
      followUps: [],
      dates: [],
      locations: [],
      mainTopics: []
    };

    // Type-specific extraction
    if (conversationType === 'meeting') {
      metadata.actionItems = await this.extractActionItemsWithLLM(deepgramData);
      metadata.decisions = await this.extractDecisionsWithLLM(deepgramData);
      metadata.followUps = await this.extractFollowUpsWithLLM(deepgramData);
    } else if (conversationType === 'medical_consultation') {
      metadata.diagnosis = await this.extractMedicalInfo(deepgramData, 'diagnosis');
      metadata.medications = await this.extractMedicalInfo(deepgramData, 'medications');
      metadata.symptoms = await this.extractMedicalInfo(deepgramData, 'symptoms');
      metadata.treatment = await this.extractMedicalInfo(deepgramData, 'treatment');
    }

    // Universal extractions
    metadata.keyPoints = await this.extractKeyPointsWithLLM(deepgramData);
    metadata.questions = await this.extractQuestionsWithLLM(deepgramData);
    metadata.mainTopics = await this.extractMainTopicsWithLLM(deepgramData);
    
    // Extract from Deepgram entities
    metadata.dates = this.extractDatesFromEntities(deepgramData.entities);
    metadata.locations = this.extractLocationsFromEntities(deepgramData.entities);
    
    return metadata;
  }

  /**
   * Extract participants from speaker data and entities
   */
  async extractParticipants(deepgramData) {
    const participants = [];
    
    // Get speaker statistics from utterances
    const speakerStats = {};
    deepgramData.utterances.forEach(utterance => {
      const speaker = utterance.speaker;
      if (!speakerStats[speaker]) {
        speakerStats[speaker] = {
          id: `speaker_${speaker}`,
          wordCount: 0,
          duration: 0,
          utteranceCount: 0
        };
      }
      speakerStats[speaker].wordCount += utterance.words?.length || 0;
      speakerStats[speaker].duration += (utterance.end - utterance.start);
      speakerStats[speaker].utteranceCount++;
    });
    
    // Extract names from entities
    const personEntities = deepgramData.entities
      .filter(e => e.label === 'PERSON' || e.entity_type === 'person')
      .map(e => e.value);
    
    // Combine speaker stats with identified names
    Object.entries(speakerStats).forEach(([speakerId, stats]) => {
      participants.push({
        ...stats,
        possibleNames: personEntities,
        dominance: stats.duration / deepgramData.duration // Speaking time percentage
      });
    });
    
    return participants;
  }

  /**
   * Extract action items using LLM
   */
  async extractActionItemsWithLLM(deepgramData) {
    const prompt = `Extract action items from this transcript. 
List specific tasks that need to be done, who should do them (if mentioned), and deadlines (if mentioned).

Transcript: ${deepgramData.transcript.substring(0, 3000)}

Format each action item as:
- Task: [description]
- Owner: [person or unknown]
- Deadline: [date or none]

Action items:`;

    try {
      // Use 70B model for action items - critical for task tracking
      const response = await this.env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
        prompt,
        max_tokens: 500,
        temperature: 0.3,
        top_p: 0.9,
        frequency_penalty: 0.2
      });
      
      return this.parseActionItems(response.response);
    } catch (error) {
      console.error('Error extracting action items:', error);
      return [];
    }
  }

  /**
   * Extract decisions using LLM
   */
  async extractDecisionsWithLLM(deepgramData) {
    const prompt = `Identify key decisions made in this conversation.
Focus on concrete decisions, agreements, or conclusions reached.

Transcript: ${deepgramData.transcript.substring(0, 3000)}

List decisions (one per line):`;

    try {
      // Use 70B model for decisions - important for accountability
      const response = await this.env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
        prompt,
        max_tokens: 400,
        temperature: 0.3,
        top_p: 0.9,
        frequency_penalty: 0.2
      });
      
      return response.response?.split('\n')
        .filter(line => line.trim().length > 10)
        .map(line => line.replace(/^[-•*]\s*/, '').trim());
    } catch (error) {
      console.error('Error extracting decisions:', error);
      return [];
    }
  }

  /**
   * Extract key points using LLM
   */
  async extractKeyPointsWithLLM(deepgramData) {
    const prompt = `Extract the 5 most important points from this conversation.
Focus on facts, not emotions or small talk.

Transcript: ${deepgramData.transcript.substring(0, 3000)}

Key points (one per line):`;

    try {
      const response = await this.env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
        prompt,
        max_tokens: 250,
        temperature: 0.3
      });
      
      return response.response?.split('\n')
        .filter(line => line.trim().length > 10)
        .slice(0, 5)
        .map(line => line.replace(/^[\d.)\-•*]\s*/, '').trim());
    } catch (error) {
      console.error('Error extracting key points:', error);
      return [];
    }
  }

  /**
   * Extract questions asked in the conversation
   */
  async extractQuestionsWithLLM(deepgramData) {
    // First try to find questions using punctuation and keywords
    const sentences = deepgramData.transcript.split(/[.!?]+/);
    const questions = sentences.filter(s => 
      s.includes('?') || 
      /\b(what|when|where|who|why|how|could|would|should|can|will|do|does|did|is|are)\b/i.test(s)
    ).slice(0, 10);
    
    if (questions.length === 0) {
      // Use LLM as fallback
      const prompt = `List questions asked in this conversation:
${deepgramData.transcript.substring(0, 2000)}

Questions:`;
      
      try {
        const response = await this.env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
          prompt,
          max_tokens: 150,
          temperature: 0.3
        });
        
        return response.response?.split('\n')
          .filter(line => line.trim().length > 10)
          .map(line => line.replace(/^[-•*]\s*/, '').trim());
      } catch (error) {
        return [];
      }
    }
    
    return questions.map(q => q.trim());
  }

  /**
   * Extract main topics using LLM combined with Deepgram topics
   */
  async extractMainTopicsWithLLM(deepgramData) {
    // Start with Deepgram's detected topics
    const deepgramTopics = [];
    deepgramData.topics.forEach(segment => {
      segment.topics?.forEach(topic => {
        if (topic.confidence_score > 0.01) {
          deepgramTopics.push(topic.topic);
        }
      });
    });
    
    // Use LLM to identify additional topics
    const prompt = `Identify the main topics discussed in this conversation.
Consider these detected topics: ${deepgramTopics.join(', ')}

Transcript excerpt: ${deepgramData.transcript.substring(0, 2000)}

List 5-10 main topics (one per line):`;

    try {
      const response = await this.env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
        prompt,
        max_tokens: 150,
        temperature: 0.4
      });
      
      const llmTopics = response.response?.split('\n')
        .filter(line => line.trim().length > 2)
        .map(line => line.replace(/^[\d.)\-•*]\s*/, '').trim());
      
      // Combine and deduplicate
      const allTopics = [...new Set([...deepgramTopics, ...llmTopics])];
      return allTopics.slice(0, 10);
    } catch (error) {
      return deepgramTopics;
    }
  }

  /**
   * Extract medical information
   */
  async extractMedicalInfo(deepgramData, infoType) {
    const medicalEntities = deepgramData.entities.filter(e => 
      e.label === 'DRUG' || e.label === 'CONDITION' || e.label === 'MEDICAL_PROCESS' ||
      e.label === 'DOSE' || e.label === 'INJURY'
    );
    
    const prompt = `Extract ${infoType} information from this medical consultation:

Medical entities found: ${medicalEntities.map(e => `${e.label}: ${e.value}`).join(', ')}

Transcript: ${deepgramData.transcript.substring(0, 3000)}

List all ${infoType} mentioned:`;

    try {
      const response = await this.env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
        prompt,
        max_tokens: 200,
        temperature: 0.3
      });
      
      return response.response?.split('\n')
        .filter(line => line.trim().length > 3)
        .map(line => line.replace(/^[-•*]\s*/, '').trim());
    } catch (error) {
      // Fallback to entities
      if (infoType === 'medications') {
        return medicalEntities.filter(e => e.label === 'DRUG').map(e => e.value);
      }
      if (infoType === 'symptoms' || infoType === 'diagnosis') {
        return medicalEntities.filter(e => e.label === 'CONDITION' || e.label === 'INJURY').map(e => e.value);
      }
      return [];
    }
  }

  /**
   * Generate advanced insights with Deepgram enhancements
   */
  async generateAdvancedInsights(deepgramData, conversationType, metadata, deepgramSummary, searchResults) {
    const insights = {
      summary: deepgramSummary || await this.generateSummary(deepgramData, conversationType),
      deepgramSummary, // Store original Deepgram summary separately
      searchMatches: this.processSearchResults(searchResults),
      sentiment: this.analyzeSentiment(deepgramData),
      engagement: this.analyzeEngagement(deepgramData),
      complexity: this.analyzeComplexity(deepgramData),
      timeline: this.extractTimeline(deepgramData),
      relationships: await this.analyzeRelationships(deepgramData, metadata),
      patterns: await this.identifyPatterns(deepgramData)
    };
    
    return insights;
  }

  /**
   * Process Deepgram search results for insights
   */
  processSearchResults(searchResults) {
    if (!searchResults || searchResults.length === 0) return [];
    
    return searchResults.map(result => ({
      query: result.query,
      matches: result.matches?.map(match => ({
        text: match.text,
        confidence: match.confidence,
        startTime: match.start,
        endTime: match.end
      })) || []
    }));
  }

  /**
   * Generate intelligent summary using LLM (fallback if Deepgram summary not available)
   */
  async generateSummary(deepgramData, conversationType) {
    const typePrompts = {
      meeting: 'Summarize this meeting focusing on decisions, action items, and next steps.',
      medical_consultation: 'Summarize this medical consultation focusing on symptoms, diagnosis, and treatment plan.',
      personal_note: 'Summarize these personal notes focusing on main thoughts and reminders.',
      default: 'Summarize this conversation focusing on key points and outcomes.'
    };
    
    const promptInstruction = typePrompts[conversationType] || typePrompts.default;
    
    const prompt = `${promptInstruction}
Be concise and factual. Avoid emotional language.

Transcript: ${deepgramData.transcript.substring(0, 4000)}

Summary:`;

    try {
      // Use 70B model for summaries - they're the main reference
      const response = await this.env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
        prompt,
        max_tokens: 600,
        temperature: 0.4,
        top_p: 0.95,
        frequency_penalty: 0.3,
        presence_penalty: 0.2
      });
      
      return response.response || 'Unable to generate summary.';
    } catch (error) {
      console.error('Error generating summary:', error);
      return `${conversationType} lasting ${Math.round(deepgramData.duration / 60)} minutes with ${deepgramData.speakerCount} participants.`;
    }
  }

  /**
   * Analyze sentiment patterns
   */
  analyzeSentiment(deepgramData) {
    const sentiments = deepgramData.sentiments;
    
    // Overall sentiment
    const overall = sentiments.average || { sentiment: 'neutral', sentiment_score: 0 };
    
    // Sentiment timeline
    const timeline = [];
    if (sentiments.segments) {
      sentiments.segments.forEach(segment => {
        timeline.push({
          text: segment.text.substring(0, 100),
          sentiment: segment.sentiment,
          score: segment.sentiment_score,
          startWord: segment.start_word,
          endWord: segment.end_word
        });
      });
    }
    
    // Find most positive and negative moments
    const sortedSegments = timeline.sort((a, b) => b.score - a.score);
    const mostPositive = sortedSegments[sortedSegments.length - 1];
    const mostNegative = sortedSegments[0];
    
    return {
      overall,
      timeline,
      mostPositive,
      mostNegative,
      distribution: this.calculateSentimentDistribution(timeline)
    };
  }

  /**
   * Analyze engagement patterns
   */
  analyzeEngagement(deepgramData) {
    const engagement = {
      turnTaking: [],
      dominance: {},
      interruptions: 0,
      silences: []
    };
    
    // Analyze turn-taking
    let lastSpeaker = null;
    deepgramData.utterances.forEach((utterance, index) => {
      if (lastSpeaker !== null && lastSpeaker !== utterance.speaker) {
        engagement.turnTaking.push({
          from: lastSpeaker,
          to: utterance.speaker,
          timestamp: utterance.start
        });
        
        // Check for interruptions (overlap in timing)
        if (index > 0 && utterance.start < deepgramData.utterances[index - 1].end) {
          engagement.interruptions++;
        }
      }
      lastSpeaker = utterance.speaker;
      
      // Track dominance
      if (!engagement.dominance[utterance.speaker]) {
        engagement.dominance[utterance.speaker] = 0;
      }
      engagement.dominance[utterance.speaker] += (utterance.end - utterance.start);
    });
    
    // Find silences (gaps > 3 seconds)
    for (let i = 1; i < deepgramData.utterances.length; i++) {
      const gap = deepgramData.utterances[i].start - deepgramData.utterances[i - 1].end;
      if (gap > 3) {
        engagement.silences.push({
          duration: gap,
          timestamp: deepgramData.utterances[i - 1].end
        });
      }
    }
    
    return engagement;
  }

  /**
   * Analyze conversation complexity
   */
  analyzeComplexity(deepgramData) {
    const words = deepgramData.words;
    
    // Calculate various complexity metrics
    const avgWordLength = words.reduce((sum, w) => sum + w.word.length, 0) / words.length;
    const uniqueWords = new Set(words.map(w => w.word.toLowerCase())).size;
    const vocabularyRichness = uniqueWords / words.length;
    
    // Estimate reading level (simple Flesch-Kincaid approximation)
    const sentences = deepgramData.transcript.split(/[.!?]+/).length;
    const syllables = words.reduce((sum, w) => sum + this.countSyllables(w.word), 0);
    const fleschScore = 206.835 - 1.015 * (words.length / sentences) - 84.6 * (syllables / words.length);
    
    return {
      wordCount: words.length,
      uniqueWords,
      vocabularyRichness,
      avgWordLength,
      readingLevel: this.getReadingLevel(fleschScore),
      technicalTerms: this.identifyTechnicalTerms(deepgramData)
    };
  }

  /**
   * Create semantic chunks for vector search with enhanced metadata
   */
  async createSemanticChunks(deepgramData, conversationType, extractedMetadata) {
    const chunks = [];
    const totalDuration = deepgramData.duration || 0;
    
    // Determine temporal position helper
    const getTemporalPosition = (start, end) => {
      const position = start / totalDuration;
      if (position < 0.2) return 'beginning';
      if (position < 0.8) return 'middle';
      return 'end';
    };
    
    // Extract main topics for context
    const mainTopics = extractedMetadata?.mainTopics || [];
    const actionItems = extractedMetadata?.actionItems || [];
    const decisions = extractedMetadata?.decisions || [];
    
    // Use paragraphs if available
    if (deepgramData.paragraphs.length > 0) {
      for (let i = 0; i < deepgramData.paragraphs.length; i++) {
        const paragraph = deepgramData.paragraphs[i];
        const text = paragraph.sentences.map(s => s.text).join(' ');
        
        // Use LLM to extract key concepts from each chunk
        const concepts = await this.extractChunkConcepts(text);
        
        // Identify if this chunk contains important elements
        const containsActionItem = actionItems.some(item => 
          text.toLowerCase().includes(item.task?.toLowerCase() || item.description?.toLowerCase())
        );
        const containsDecision = decisions.some(decision => 
          text.toLowerCase().includes(decision.toLowerCase())
        );
        
        // Determine chunk importance
        const importance = this.calculateChunkImportance(
          text, containsActionItem, containsDecision, paragraph.sentiment
        );
        
        chunks.push({
          id: uuidv4(),
          text,
          type: 'paragraph',
          start: paragraph.start,
          end: paragraph.end,
          speaker: paragraph.speaker,
          sentiment: paragraph.sentiment,
          concepts,
          wordCount: paragraph.num_words,
          // Enhanced metadata for better retrieval
          conversationType,
          temporalPosition: getTemporalPosition(paragraph.start, paragraph.end),
          chunkIndex: i,
          totalChunks: deepgramData.paragraphs.length,
          relatedTopics: mainTopics.filter(topic => 
            text.toLowerCase().includes(topic.toLowerCase())
          ),
          containsActionItem,
          containsDecision,
          importance
        });
      }
    } else {
      // Fallback to creating chunks from utterances with enhanced metadata
      for (let i = 0; i < deepgramData.utterances.length; i++) {
        const utterance = deepgramData.utterances[i];
        const text = utterance.transcript;
        const concepts = await this.extractChunkConcepts(text);
        
        // Check for important elements
        const containsActionItem = actionItems.some(item => 
          text.toLowerCase().includes(item.task?.toLowerCase() || item.description?.toLowerCase())
        );
        const containsDecision = decisions.some(decision => 
          text.toLowerCase().includes(decision.toLowerCase())
        );
        
        const importance = this.calculateChunkImportance(
          text, containsActionItem, containsDecision, null
        );
        
        chunks.push({
          id: uuidv4(),
          text,
          type: 'utterance',
          start: utterance.start,
          end: utterance.end,
          speaker: utterance.speaker,
          concepts,
          wordCount: utterance.words?.length || 0,
          // Enhanced metadata
          conversationType,
          temporalPosition: getTemporalPosition(utterance.start, utterance.end),
          chunkIndex: i,
          totalChunks: deepgramData.utterances.length,
          relatedTopics: mainTopics.filter(topic => 
            text.toLowerCase().includes(topic.toLowerCase())
          ),
          containsActionItem,
          containsDecision,
          importance
        });
      }
    }
    
    return chunks;
  }

  /**
   * Calculate chunk importance score
   */
  calculateChunkImportance(text, containsActionItem, containsDecision, sentiment) {
    let score = 0.5; // Base score
    
    // Boost for action items and decisions
    if (containsActionItem) score += 0.2;
    if (containsDecision) score += 0.2;
    
    // Boost for questions
    if (text.includes('?')) score += 0.1;
    
    // Boost for strong sentiment
    if (sentiment === 'positive' || sentiment === 'negative') score += 0.1;
    
    // Boost for keywords indicating importance
    const importantKeywords = ['important', 'critical', 'urgent', 'priority', 'must', 'need', 'require', 'deadline'];
    if (importantKeywords.some(keyword => text.toLowerCase().includes(keyword))) {
      score += 0.15;
    }
    
    return Math.min(score, 1.0);
  }

  /**
   * Extract key concepts from a chunk
   */
  async extractChunkConcepts(text) {
    if (text.length < 50) return [];
    
    const prompt = `Extract 3-5 key concepts from this text (list only the concepts, one per line):
${text.substring(0, 500)}`;

    try {
      const response = await this.env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
        prompt,
        max_tokens: 50,
        temperature: 0.3
      });
      
      return response.response?.split('\n')
        .filter(line => line.trim().length > 2)
        .slice(0, 5)
        .map(line => line.replace(/^[-•*\d.]\s*/, '').trim());
    } catch (error) {
      return [];
    }
  }

  /**
   * Generate embeddings for chunks with enriched context
   */
  async generateEmbeddings(chunks, jobId, conversationType, extractedMetadata) {
    const embeddedChunks = [];
    
    // Prepare conversation-level context for all embeddings
    const conversationContext = [
      `Conversation type: ${conversationType}`,
      extractedMetadata?.mainTopics?.length > 0 ? `Topics: ${extractedMetadata.mainTopics.slice(0, 5).join(', ')}` : '',
      extractedMetadata?.participants?.length > 1 ? `Multi-speaker conversation with ${extractedMetadata.participants.length} participants` : ''
    ].filter(Boolean).join('. ');
    
    for (const chunk of chunks) {
      try {
        // Create richly enhanced text for embedding
        const enhancedTextParts = [
          chunk.text,
          conversationContext,
          chunk.concepts.length > 0 ? `Key concepts: ${chunk.concepts.join(', ')}` : '',
          chunk.relatedTopics?.length > 0 ? `Related topics: ${chunk.relatedTopics.join(', ')}` : '',
          chunk.temporalPosition ? `Position: ${chunk.temporalPosition} of conversation` : '',
          chunk.containsActionItem ? 'Contains action item' : '',
          chunk.containsDecision ? 'Contains decision' : '',
          chunk.sentiment ? `Sentiment: ${chunk.sentiment}` : '',
          chunk.speaker ? `Speaker ${chunk.speaker}` : ''
        ].filter(Boolean);
        
        const enhancedText = enhancedTextParts.join('. ');
        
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
            start: chunk.start,
            end: chunk.end,
            speaker: chunk.speaker,
            sentiment: chunk.sentiment,
            concepts: chunk.concepts,
            wordCount: chunk.wordCount,
            // New enriched metadata fields
            conversationType,
            temporalPosition: chunk.temporalPosition,
            chunkIndex: chunk.chunkIndex,
            totalChunks: chunk.totalChunks,
            relatedTopics: chunk.relatedTopics,
            containsActionItem: chunk.containsActionItem,
            containsDecision: chunk.containsDecision,
            importance: chunk.importance
          }
        });
      } catch (error) {
        console.error(`Error generating embedding for chunk ${chunk.id}:`, error);
      }
    }
    
    return embeddedChunks;
  }

  /**
   * Store comprehensive analysis in database
   */
  async storeAnalysis(jobId, analysisData) {
    const {
      deepgramData,
      conversationType,
      extractedMetadata,
      insights,
      embeddedChunks,
      audioKey
    } = analysisData;
    
    // Store in vector database
    if (this.env.VECTOR_INDEX && embeddedChunks.length > 0) {
      await this.env.VECTOR_INDEX.upsert(embeddedChunks.map(chunk => ({
        id: chunk.id,
        values: chunk.values,
        metadata: chunk.metadata
      })));
    }
    
    // Store main catalog entry
    await this.env.DB.prepare(`
      INSERT INTO transcription_catalog (
        id, job_id, audio_key, full_text,
        conversation_type, participants_count,
        entities, topics, chunk_count,
        duration_seconds, word_count,
        metadata_json, insights_json,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `).bind(
      uuidv4(),
      jobId,
      audioKey,
      deepgramData.transcript.substring(0, 5000),
      conversationType,
      deepgramData.speakerCount,
      JSON.stringify(this.extractEntitiesSummary(deepgramData.entities)),
      JSON.stringify(extractedMetadata.mainTopics),
      embeddedChunks.length,
      deepgramData.duration,
      deepgramData.words.length,
      JSON.stringify(extractedMetadata),
      JSON.stringify(insights)
    ).run();
    
    // Store action items separately for easy querying
    for (const actionItem of extractedMetadata.actionItems || []) {
      await this.env.DB.prepare(`
        INSERT INTO action_items (id, job_id, description, owner, deadline, status)
        VALUES (?, ?, ?, ?, ?, 'pending')
      `).bind(
        uuidv4(),
        jobId,
        actionItem.task,
        actionItem.owner || 'unassigned',
        actionItem.deadline || null
      ).run();
    }
    
    // Store key topics for searching
    for (const topic of extractedMetadata.mainTopics || []) {
      await this.env.DB.prepare(`
        INSERT INTO transcription_topics (id, job_id, topic)
        VALUES (?, ?, ?)
      `).bind(uuidv4(), jobId, topic).run();
    }
    
    // Store participant information
    for (const participant of extractedMetadata.participants || []) {
      await this.env.DB.prepare(`
        INSERT INTO conversation_participants (
          id, job_id, speaker_id, word_count, 
          speaking_duration, dominance_percentage
        ) VALUES (?, ?, ?, ?, ?, ?)
      `).bind(
        uuidv4(),
        jobId,
        participant.id,
        participant.wordCount,
        participant.duration,
        participant.dominance
      ).run();
    }
  }

  // Helper methods

  extractDatesFromEntities(entities) {
    return entities
      .filter(e => e.label === 'DATE' || e.label === 'TIME' || e.label === 'DURATION')
      .map(e => ({ value: e.value, type: e.label }));
  }

  extractLocationsFromEntities(entities) {
    return entities
      .filter(e => e.label === 'LOCATION' || e.label === 'ORIGIN')
      .map(e => e.value);
  }

  extractEntitiesSummary(entities) {
    const summary = {
      people: [],
      organizations: [],
      locations: [],
      dates: [],
      medical: [],
      other: []
    };
    
    entities.forEach(entity => {
      switch (entity.label) {
        case 'PERSON':
          summary.people.push(entity.value);
          break;
        case 'ORGANIZATION':
          summary.organizations.push(entity.value);
          break;
        case 'LOCATION':
        case 'ORIGIN':
          summary.locations.push(entity.value);
          break;
        case 'DATE':
        case 'TIME':
        case 'DURATION':
          summary.dates.push(entity.value);
          break;
        case 'DRUG':
        case 'CONDITION':
        case 'MEDICAL_PROCESS':
          summary.medical.push({ type: entity.label, value: entity.value });
          break;
        default:
          summary.other.push({ type: entity.label, value: entity.value });
      }
    });
    
    return summary;
  }

  parseActionItems(text) {
    if (!text) return [];
    
    const items = [];
    const lines = text.split('\n');
    let currentItem = {};
    
    lines.forEach(line => {
      if (line.toLowerCase().includes('task:')) {
        if (currentItem.task) items.push(currentItem);
        currentItem = { task: line.split(':')[1]?.trim() };
      } else if (line.toLowerCase().includes('owner:')) {
        currentItem.owner = line.split(':')[1]?.trim();
      } else if (line.toLowerCase().includes('deadline:')) {
        currentItem.deadline = line.split(':')[1]?.trim();
      }
    });
    
    if (currentItem.task) items.push(currentItem);
    return items;
  }

  extractFollowUpsWithLLM(deepgramData) {
    return this.extractActionItemsWithLLM(deepgramData);
  }

  extractTimeline(deepgramData) {
    const events = [];
    
    // Extract time references from entities
    const timeEntities = deepgramData.entities.filter(e => 
      e.label === 'DATE' || e.label === 'TIME' || e.label === 'DURATION'
    );
    
    timeEntities.forEach(entity => {
      events.push({
        type: 'time_reference',
        value: entity.value,
        position: entity.start_word
      });
    });
    
    return events.sort((a, b) => a.position - b.position);
  }

  async analyzeRelationships(deepgramData, metadata) {
    const relationships = [];
    
    // Find person-to-person mentions
    const people = deepgramData.entities
      .filter(e => e.label === 'PERSON')
      .map(e => e.value);
    
    // Look for co-occurrences
    for (let i = 0; i < people.length - 1; i++) {
      for (let j = i + 1; j < people.length; j++) {
        relationships.push({
          person1: people[i],
          person2: people[j],
          type: 'mentioned_together'
        });
      }
    }
    
    return relationships;
  }

  async identifyPatterns(deepgramData) {
    // Identify recurring themes or phrases
    const words = deepgramData.words.map(w => w.word.toLowerCase());
    const phrases = {};
    
    // Look for 2-3 word phrases that repeat
    for (let i = 0; i < words.length - 2; i++) {
      const phrase2 = `${words[i]} ${words[i + 1]}`;
      const phrase3 = `${words[i]} ${words[i + 1]} ${words[i + 2]}`;
      
      phrases[phrase2] = (phrases[phrase2] || 0) + 1;
      phrases[phrase3] = (phrases[phrase3] || 0) + 1;
    }
    
    // Filter to phrases that appear multiple times
    const recurringPhrases = Object.entries(phrases)
      .filter(([phrase, count]) => count > 2)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([phrase, count]) => ({ phrase, count }));
    
    return { recurringPhrases };
  }

  calculateSentimentDistribution(timeline) {
    const distribution = {
      positive: 0,
      neutral: 0,
      negative: 0
    };
    
    timeline.forEach(segment => {
      distribution[segment.sentiment]++;
    });
    
    const total = timeline.length;
    return {
      positive: distribution.positive / total,
      neutral: distribution.neutral / total,
      negative: distribution.negative / total
    };
  }

  countSyllables(word) {
    // Simple syllable counting heuristic
    word = word.toLowerCase();
    let count = 0;
    let previousWasVowel = false;
    
    for (let i = 0; i < word.length; i++) {
      const isVowel = /[aeiou]/.test(word[i]);
      if (isVowel && !previousWasVowel) count++;
      previousWasVowel = isVowel;
    }
    
    return Math.max(1, count);
  }

  getReadingLevel(fleschScore) {
    if (fleschScore >= 90) return 'Very Easy (5th grade)';
    if (fleschScore >= 80) return 'Easy (6th grade)';
    if (fleschScore >= 70) return 'Fairly Easy (7th grade)';
    if (fleschScore >= 60) return 'Standard (8-9th grade)';
    if (fleschScore >= 50) return 'Fairly Difficult (10-12th grade)';
    if (fleschScore >= 30) return 'Difficult (College)';
    return 'Very Difficult (Graduate)';
  }

  identifyTechnicalTerms(deepgramData) {
    // Look for domain-specific terms from entities
    const technical = deepgramData.entities
      .filter(e => ['DRUG', 'CONDITION', 'MEDICAL_PROCESS', 'DOSE'].includes(e.label))
      .map(e => e.value);
    
    return [...new Set(technical)];
  }
}

export default AdvancedConversationAnalyzer;