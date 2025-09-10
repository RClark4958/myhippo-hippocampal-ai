import { uuidv4 } from '../handlers/utils';
import TranscriptionProcessor from './transcription-processor';

class ChatService {
  constructor(env) {
    this.env = env;
    this.processor = new TranscriptionProcessor(env);
  }

  async createSession(userId, initialMessage) {
    const sessionId = uuidv4();
    const title = initialMessage.substring(0, 50) + (initialMessage.length > 50 ? '...' : '');
    
    await this.env.DB.prepare(`
      INSERT INTO conversation_sessions (id, user_id, title)
      VALUES (?, ?, ?)
    `).bind(sessionId, userId, title).run();
    
    return sessionId;
  }

  async processMessage(sessionId, message, userId) {
    try {
      // Store user message
      await this.storeMessage(sessionId, 'user', message);
      
      // Search for relevant context from transcriptions
      const context = await this.findRelevantContext(message);
      
      // Generate response using AI with context
      const response = await this.generateResponse(message, context, sessionId);
      
      // Store assistant response with context references
      const contextJobIds = context.map(c => c.jobData?.job_id).filter(Boolean);
      await this.storeMessage(sessionId, 'assistant', response, contextJobIds);
      
      return {
        response,
        context: context.map(c => ({
          jobId: c.jobData?.job_id,
          date: c.jobData?.recording_date,
          snippet: c.metadata?.text,
          relevance: c.relevanceScore
        }))
      };
    } catch (error) {
      console.error('Error processing chat message:', error);
      throw error;
    }
  }

  async findRelevantContext(query, limit = 8) {
    // Analyze query intent to determine what type of information to search for
    const queryIntent = await this.analyzeQueryIntent(query);
    
    // Search transcriptions using multiple strategies
    const results = await Promise.all([
      // Vector similarity search with enriched query
      this.processor.searchTranscriptions(query, limit * 2),
      // Keyword and entity search
      this.searchByKeywords(this.extractKeywords(query)),
      // Search by conversation type if relevant
      queryIntent.conversationType ? this.searchByConversationType(queryIntent.conversationType) : Promise.resolve([]),
      // Search for action items if query is task-related
      queryIntent.isTaskRelated ? this.searchActionItems(query) : Promise.resolve([]),
      // Search meeting records if query is meeting-related
      queryIntent.isMeetingRelated ? this.searchMeetingRecords(query) : Promise.resolve([]),
      // Search medical records if query is health-related
      queryIntent.isMedicalRelated ? this.searchMedicalRecords(query) : Promise.resolve([]),
      // Search by time range if temporal context detected
      queryIntent.timeRange ? this.searchByTimeRange(queryIntent.timeRange) : Promise.resolve([])
    ]);
    
    // Flatten and combine all results
    const [vectorResults, keywordResults, typeResults, actionResults, meetingResults, medicalResults, timeResults] = results;
    
    // Combine with enriched metadata
    const combinedResults = await this.combineAndEnrichResults(
      vectorResults, keywordResults, typeResults, actionResults, 
      meetingResults, medicalResults, timeResults
    );
    
    // Score and rank results based on relevance
    const rankedResults = await this.rankResultsByRelevance(combinedResults, query, queryIntent);
    
    return rankedResults.slice(0, limit);
  }

  extractKeywords(query) {
    // Enhanced keyword extraction with phrase detection
    const words = query.toLowerCase().split(/\s+/);
    const stopWords = new Set(['what', 'when', 'where', 'who', 'how', 'why', 'did', 'do', 'does', 'was', 'were', 'is', 'are', 'the', 'a', 'an', 'about', 'tell', 'me', 'find', 'search', 'look', 'for', 'in', 'on', 'at', 'with', 'from', 'to']);
    
    const keywords = words.filter(word => word.length > 2 && !stopWords.has(word));
    
    // Also extract important phrases
    const phrases = [];
    const importantPhrases = [
      /action items?/i, /follow ups?/i, /decisions?/i, /next steps?/i,
      /meetings?/i, /discussions?/i, /talked about/i, /mentioned/i,
      /symptoms?/i, /diagnosis/i, /medications?/i, /treatment/i
    ];
    
    importantPhrases.forEach(pattern => {
      if (pattern.test(query)) {
        phrases.push(query.match(pattern)[0].toLowerCase());
      }
    });
    
    return { keywords, phrases };
  }

  async searchByKeywords(keywordData) {
    const { keywords = [], phrases = [] } = keywordData;
    if (keywords.length === 0 && phrases.length === 0) return [];
    
    const results = [];
    
    // Search in topics with enhanced queries
    for (const keyword of keywords) {
      const topicResults = await this.env.DB.prepare(`
        SELECT DISTINCT tc.*, tj.created_at as recording_date,
               tc.conversation_type, tc.metadata_json, tc.insights_json
        FROM transcription_topics tt
        JOIN transcription_catalog tc ON tt.job_id = tc.job_id
        JOIN transcription_jobs tj ON tc.job_id = tj.id
        WHERE LOWER(tt.topic) LIKE ?
        ORDER BY tj.created_at DESC
        LIMIT 5
      `).bind(`%${keyword}%`).all();
      
      results.push(...(topicResults.results || []));
    }
    
    // Search in entities
    for (const keyword of keywords) {
      const entityResults = await this.env.DB.prepare(`
        SELECT DISTINCT tc.*, tj.created_at as recording_date,
               tc.conversation_type, tc.metadata_json, tc.insights_json
        FROM transcription_entities te
        JOIN transcription_catalog tc ON te.job_id = tc.job_id
        JOIN transcription_jobs tj ON tc.job_id = tj.id
        WHERE LOWER(te.entity_value) LIKE ?
        ORDER BY tj.created_at DESC
        LIMIT 5
      `).bind(`%${keyword}%`).all();
      
      results.push(...(entityResults.results || []));
    }
    
    // Search in full text for phrases
    for (const phrase of phrases) {
      const phraseResults = await this.env.DB.prepare(`
        SELECT tc.*, tj.created_at as recording_date,
               tc.conversation_type, tc.metadata_json, tc.insights_json
        FROM transcription_catalog tc
        JOIN transcription_jobs tj ON tc.job_id = tj.id
        WHERE LOWER(tc.full_text) LIKE ?
        ORDER BY tj.created_at DESC
        LIMIT 3
      `).bind(`%${phrase}%`).all();
      
      results.push(...(phraseResults.results || []));
    }
    
    return results.map(r => ({
      jobData: r,
      relevanceScore: 0.7,
      metadata: { 
        text: r.full_text,
        conversationType: r.conversation_type,
        insights: r.insights_json ? JSON.parse(r.insights_json) : null,
        extractedMetadata: r.metadata_json ? JSON.parse(r.metadata_json) : null
      }
    }));
  }

  async combineAndEnrichResults(...resultSets) {
    const seen = new Set();
    const combined = [];
    const jobIds = new Set();
    
    // Collect all unique job IDs first
    for (const results of resultSets) {
      for (const result of results) {
        const jobId = result.jobData?.job_id || result.job_id;
        if (jobId) jobIds.add(jobId);
      }
    }
    
    // Batch fetch all enrichment data
    const enrichmentData = await this.batchFetchEnrichmentData([...jobIds]);
    
    // Combine and enrich results
    for (const results of resultSets) {
      for (const result of results) {
        const jobId = result.jobData?.job_id || result.job_id;
        if (jobId && !seen.has(jobId)) {
          seen.add(jobId);
          
          // Enrich the result with additional data
          const enriched = {
            ...result,
            enrichment: enrichmentData[jobId] || {},
            metadata: {
              ...result.metadata,
              ...enrichmentData[jobId]
            }
          };
          
          combined.push(enriched);
        }
      }
    }
    
    return combined;
  }

  async batchFetchEnrichmentData(jobIds) {
    if (jobIds.length === 0) return {};
    
    const enrichmentData = {};
    
    // Batch fetch action items
    const actionItems = await this.env.DB.prepare(`
      SELECT job_id, description, owner, deadline, status
      FROM action_items
      WHERE job_id IN (${jobIds.map(() => '?').join(',')})
    `).bind(...jobIds).all();
    
    // Batch fetch participants
    const participants = await this.env.DB.prepare(`
      SELECT job_id, speaker_id, word_count, dominance_percentage
      FROM conversation_participants
      WHERE job_id IN (${jobIds.map(() => '?').join(',')})
    `).bind(...jobIds).all();
    
    // Batch fetch questions
    const questions = await this.env.DB.prepare(`
      SELECT job_id, question, answer, answered
      FROM conversation_questions
      WHERE job_id IN (${jobIds.map(() => '?').join(',')})
    `).bind(...jobIds).all();
    
    // Batch fetch sentiment analysis
    const sentiments = await this.env.DB.prepare(`
      SELECT job_id, overall_sentiment, overall_score, emotional_arc
      FROM sentiment_analysis
      WHERE job_id IN (${jobIds.map(() => '?').join(',')})
    `).bind(...jobIds).all();
    
    // Organize data by job ID
    jobIds.forEach(jobId => {
      enrichmentData[jobId] = {
        actionItems: (actionItems.results || []).filter(a => a.job_id === jobId),
        participants: (participants.results || []).filter(p => p.job_id === jobId),
        questions: (questions.results || []).filter(q => q.job_id === jobId),
        sentiment: (sentiments.results || []).find(s => s.job_id === jobId)
      };
    });
    
    return enrichmentData;
  }

  async generateResponse(message, context, sessionId) {
    // Prepare comprehensive context with structured information
    const structuredContext = await this.prepareStructuredContext(context);
    
    // Get conversation history
    const history = await this.getConversationHistory(sessionId, 10);
    
    // Enhanced system prompt with detailed instructions
    const systemPrompt = `You are an advanced AI assistant with access to detailed transcriptions and analysis of the user's personal audio recordings. 

Your capabilities include:
- Understanding conversations, meetings, medical consultations, personal notes, and other recording types
- Accessing extracted metadata like action items, decisions, participants, topics, and sentiments
- Providing comprehensive, detailed responses with specific references to recordings
- Identifying patterns and connections across multiple recordings
- Offering insights based on temporal context and conversation analysis

Important guidelines:
1. Provide DETAILED, COMPREHENSIVE responses that fully utilize all available context
2. Reference specific dates, conversation types, and participants when relevant
3. Include action items, decisions, and follow-ups when discussing meetings
4. Mention emotional tone and sentiment when it adds value
5. Draw connections between related recordings when appropriate
6. Use bullet points and structured formatting for clarity
7. If information is partial, explain what you found and what might be missing
8. Be conversational but thorough - aim for responses that are genuinely helpful`;
    
    const conversationContext = history.map(msg => 
      `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`
    ).join('\n');
    
    const prompt = `${systemPrompt}

Previous conversation:
${conversationContext}

${structuredContext}

User question: ${message}

Please provide a comprehensive, detailed response that fully addresses the user's question. Include specific references to recordings, dates, participants, and any relevant metadata. Structure your response clearly with appropriate formatting:`;
    
    // Generate response using Cloudflare AI - use 70B model with increased token limit
    try {
      const response = await this.env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
        prompt,
        max_tokens: 1500, // Increased from 500 for more detailed responses
        temperature: 0.6, // Slightly lower for more focused responses
        top_p: 0.95,
        frequency_penalty: 0.3, // Reduce repetition
        presence_penalty: 0.3 // Encourage diverse content
      });
      
      return response.response || this.generateFallbackResponse(context, structuredContext);
    } catch (error) {
      console.error('Error generating AI response:', error);
      return this.generateFallbackResponse(context, structuredContext);
    }
  }

  async prepareStructuredContext(context) {
    if (context.length === 0) {
      return "No relevant recordings found for this query.";
    }
    
    let structuredContext = "RELEVANT RECORDINGS AND ANALYSIS:\n\n";
    
    for (let i = 0; i < context.length; i++) {
      const c = context[i];
      const date = new Date(c.jobData?.recording_date || c.jobData?.created_at).toLocaleDateString();
      const time = new Date(c.jobData?.recording_date || c.jobData?.created_at).toLocaleTimeString();
      const conversationType = c.metadata?.conversationType || c.jobData?.conversation_type || 'conversation';
      
      structuredContext += `### Recording ${i + 1} - ${conversationType.charAt(0).toUpperCase() + conversationType.slice(1).replace('_', ' ')}\n`;
      structuredContext += `**Date/Time:** ${date} at ${time}\n`;
      structuredContext += `**Duration:** ${Math.round((c.jobData?.duration_seconds || 0) / 60)} minutes\n`;
      structuredContext += `**Participants:** ${c.jobData?.participants_count || c.metadata?.participants?.length || 'Unknown'} speaker(s)\n`;
      
      // Add insights summary if available
      if (c.metadata?.insights) {
        const insights = typeof c.metadata.insights === 'string' ? 
          JSON.parse(c.metadata.insights) : c.metadata.insights;
        
        if (insights.summary) {
          structuredContext += `\n**Summary:**\n${insights.summary}\n`;
        }
        
        if (insights.sentiment?.overall) {
          structuredContext += `\n**Overall Sentiment:** ${insights.sentiment.overall.sentiment} (score: ${insights.sentiment.overall.sentiment_score?.toFixed(2) || 'N/A'})\n`;
        }
      }
      
      // Add extracted metadata
      if (c.metadata?.extractedMetadata || c.enrichment) {
        const metadata = c.metadata?.extractedMetadata || c.enrichment;
        
        if (metadata.actionItems?.length > 0) {
          structuredContext += `\n**Action Items:**\n`;
          metadata.actionItems.forEach(item => {
            structuredContext += `- ${item.task || item.description}${item.owner ? ` (Owner: ${item.owner})` : ''}${item.deadline ? ` [Due: ${item.deadline}]` : ''}\n`;
          });
        }
        
        if (metadata.decisions?.length > 0) {
          structuredContext += `\n**Decisions Made:**\n`;
          metadata.decisions.forEach(decision => {
            structuredContext += `- ${decision}\n`;
          });
        }
        
        if (metadata.keyPoints?.length > 0) {
          structuredContext += `\n**Key Points:**\n`;
          metadata.keyPoints.forEach(point => {
            structuredContext += `- ${point}\n`;
          });
        }
        
        if (metadata.mainTopics?.length > 0) {
          structuredContext += `\n**Main Topics:** ${metadata.mainTopics.join(', ')}\n`;
        }
        
        if (metadata.questions?.length > 0) {
          structuredContext += `\n**Questions Raised:**\n`;
          metadata.questions.slice(0, 5).forEach(q => {
            structuredContext += `- ${q.question || q}\n`;
          });
        }
      }
      
      // Add relevant transcript excerpt
      if (c.metadata?.text || c.jobData?.full_text) {
        const text = c.metadata?.text || c.jobData?.full_text || '';
        const excerpt = text.substring(0, 500);
        structuredContext += `\n**Relevant Excerpt:**\n"${excerpt}${text.length > 500 ? '...' : ''}"\n`;
      }
      
      structuredContext += `\n---\n\n`;
    }
    
    return structuredContext;
  }

  generateFallbackResponse(context, structuredContext) {
    if (context.length > 0) {
      let response = `I found ${context.length} relevant recording${context.length > 1 ? 's' : ''} that may help answer your question:\n\n`;
      
      context.forEach((c, i) => {
        const date = new Date(c.jobData?.recording_date || c.jobData?.created_at).toLocaleDateString();
        const type = c.metadata?.conversationType || c.jobData?.conversation_type || 'conversation';
        response += `${i + 1}. ${type.charAt(0).toUpperCase() + type.slice(1).replace('_', ' ')} from ${date}\n`;
        
        if (c.metadata?.insights?.summary) {
          response += `   Summary: ${c.metadata.insights.summary.substring(0, 200)}...\n`;
        } else if (c.metadata?.text) {
          response += `   Content: "${c.metadata.text.substring(0, 200)}..."\n`;
        }
        response += `\n`;
      });
      
      return response;
    } else {
      return "I couldn't find any relevant information in your recordings about that topic. Try rephrasing your question or asking about a different aspect.";
    }
  }

  async storeMessage(sessionId, role, content, contextJobIds = null) {
    await this.env.DB.prepare(`
      INSERT INTO chat_messages (id, session_id, role, content, context_job_ids)
      VALUES (?, ?, ?, ?, ?)
    `).bind(
      uuidv4(),
      sessionId,
      role,
      content,
      contextJobIds ? JSON.stringify(contextJobIds) : null
    ).run();
    
    // Update session updated_at
    await this.env.DB.prepare(`
      UPDATE conversation_sessions 
      SET updated_at = CURRENT_TIMESTAMP 
      WHERE id = ?
    `).bind(sessionId).run();
  }

  async getConversationHistory(sessionId, limit = 10) {
    const result = await this.env.DB.prepare(`
      SELECT role, content 
      FROM chat_messages 
      WHERE session_id = ? 
      ORDER BY created_at DESC 
      LIMIT ?
    `).bind(sessionId, limit).all();
    
    return (result.results || []).reverse();
  }

  async getSessions(userId, limit = 20) {
    const result = await this.env.DB.prepare(`
      SELECT * FROM conversation_sessions 
      WHERE user_id = ? 
      ORDER BY updated_at DESC 
      LIMIT ?
    `).bind(userId, limit).all();
    
    return result.results || [];
  }

  async getSessionMessages(sessionId) {
    const result = await this.env.DB.prepare(`
      SELECT * FROM chat_messages 
      WHERE session_id = ? 
      ORDER BY created_at ASC
    `).bind(sessionId).all();
    
    return result.results || [];
  }

  // New methods for enhanced search capabilities
  async analyzeQueryIntent(query) {
    const lowerQuery = query.toLowerCase();
    
    const intent = {
      conversationType: null,
      isTaskRelated: false,
      isMeetingRelated: false,
      isMedicalRelated: false,
      timeRange: null,
      entities: []
    };
    
    // Detect conversation type mentions
    const typePatterns = {
      meeting: /\b(meeting|standup|planning|review|conference|discussion)\b/i,
      medical_consultation: /\b(doctor|medical|health|symptom|diagnosis|medication|treatment|appointment)\b/i,
      personal_note: /\b(note|reminder|thought|idea|personal)\b/i,
      phone_call: /\b(call|phone|conversation with|spoke to|talked to)\b/i,
      interview: /\b(interview|q&a|question.*answer)\b/i
    };
    
    for (const [type, pattern] of Object.entries(typePatterns)) {
      if (pattern.test(query)) {
        intent.conversationType = type;
        break;
      }
    }
    
    // Detect task-related queries
    intent.isTaskRelated = /\b(action item|task|todo|follow up|next step|assignment|deadline|due)\b/i.test(query);
    
    // Detect meeting-related queries
    intent.isMeetingRelated = /\b(meeting|agenda|decision|attendee|participant|discussed)\b/i.test(query);
    
    // Detect medical-related queries
    intent.isMedicalRelated = /\b(health|medical|doctor|symptom|medication|diagnosis|treatment|pain|condition)\b/i.test(query);
    
    // Detect time ranges
    const timePatterns = {
      today: /\btoday\b/i,
      yesterday: /\byesterday\b/i,
      thisWeek: /\bthis week\b/i,
      lastWeek: /\blast week\b/i,
      thisMonth: /\bthis month\b/i,
      lastMonth: /\blast month\b/i
    };
    
    for (const [range, pattern] of Object.entries(timePatterns)) {
      if (pattern.test(query)) {
        intent.timeRange = this.calculateTimeRange(range);
        break;
      }
    }
    
    return intent;
  }

  calculateTimeRange(range) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    switch(range) {
      case 'today':
        return { start: today, end: now };
      case 'yesterday':
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        return { start: yesterday, end: today };
      case 'thisWeek':
        const weekStart = new Date(today);
        weekStart.setDate(weekStart.getDate() - weekStart.getDay());
        return { start: weekStart, end: now };
      case 'lastWeek':
        const lastWeekEnd = new Date(today);
        lastWeekEnd.setDate(lastWeekEnd.getDate() - lastWeekEnd.getDay());
        const lastWeekStart = new Date(lastWeekEnd);
        lastWeekStart.setDate(lastWeekStart.getDate() - 7);
        return { start: lastWeekStart, end: lastWeekEnd };
      case 'thisMonth':
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        return { start: monthStart, end: now };
      case 'lastMonth':
        const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
        const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        return { start: lastMonthStart, end: lastMonthEnd };
      default:
        return null;
    }
  }

  async searchByConversationType(type) {
    const results = await this.env.DB.prepare(`
      SELECT tc.*, tj.created_at as recording_date
      FROM transcription_catalog tc
      JOIN transcription_jobs tj ON tc.job_id = tj.id
      WHERE tc.conversation_type = ?
      ORDER BY tj.created_at DESC
      LIMIT 10
    `).bind(type).all();
    
    return (results.results || []).map(r => ({
      jobData: r,
      relevanceScore: 0.8,
      metadata: {
        text: r.full_text,
        conversationType: r.conversation_type,
        insights: r.insights_json ? JSON.parse(r.insights_json) : null,
        extractedMetadata: r.metadata_json ? JSON.parse(r.metadata_json) : null
      }
    }));
  }

  async searchActionItems(query) {
    const keywords = this.extractKeywords(query).keywords;
    const keywordConditions = keywords.map(() => 'LOWER(ai.description) LIKE ?').join(' OR ');
    const keywordBindings = keywords.map(k => `%${k}%`);
    
    const results = await this.env.DB.prepare(`
      SELECT DISTINCT tc.*, tj.created_at as recording_date,
             ai.description as action_item, ai.owner, ai.deadline, ai.status
      FROM action_items ai
      JOIN transcription_catalog tc ON ai.job_id = tc.job_id
      JOIN transcription_jobs tj ON tc.job_id = tj.id
      WHERE ${keywordConditions || '1=1'}
      ORDER BY tj.created_at DESC
      LIMIT 10
    `).bind(...keywordBindings).all();
    
    return (results.results || []).map(r => ({
      jobData: r,
      relevanceScore: 0.9,
      metadata: {
        text: r.full_text,
        conversationType: r.conversation_type,
        actionItem: {
          description: r.action_item,
          owner: r.owner,
          deadline: r.deadline,
          status: r.status
        },
        insights: r.insights_json ? JSON.parse(r.insights_json) : null
      }
    }));
  }

  async searchMeetingRecords(query) {
    const results = await this.env.DB.prepare(`
      SELECT tc.*, tj.created_at as recording_date,
             mr.meeting_type, mr.agenda_items, mr.decisions, mr.attendees
      FROM meeting_records mr
      JOIN transcription_catalog tc ON mr.job_id = tc.job_id
      JOIN transcription_jobs tj ON tc.job_id = tj.id
      ORDER BY tj.created_at DESC
      LIMIT 10
    `).all();
    
    return (results.results || []).map(r => ({
      jobData: r,
      relevanceScore: 0.85,
      metadata: {
        text: r.full_text,
        conversationType: 'meeting',
        meetingInfo: {
          type: r.meeting_type,
          agenda: r.agenda_items ? JSON.parse(r.agenda_items) : [],
          decisions: r.decisions ? JSON.parse(r.decisions) : [],
          attendees: r.attendees ? JSON.parse(r.attendees) : []
        },
        insights: r.insights_json ? JSON.parse(r.insights_json) : null
      }
    }));
  }

  async searchMedicalRecords(query) {
    const results = await this.env.DB.prepare(`
      SELECT tc.*, tj.created_at as recording_date,
             mr.symptoms, mr.diagnosis, mr.medications, mr.treatment_plan
      FROM medical_records mr
      JOIN transcription_catalog tc ON mr.job_id = tc.job_id
      JOIN transcription_jobs tj ON tc.job_id = tj.id
      ORDER BY tj.created_at DESC
      LIMIT 10
    `).all();
    
    return (results.results || []).map(r => ({
      jobData: r,
      relevanceScore: 0.85,
      metadata: {
        text: r.full_text,
        conversationType: 'medical_consultation',
        medicalInfo: {
          symptoms: r.symptoms ? JSON.parse(r.symptoms) : [],
          diagnosis: r.diagnosis ? JSON.parse(r.diagnosis) : [],
          medications: r.medications ? JSON.parse(r.medications) : [],
          treatmentPlan: r.treatment_plan ? JSON.parse(r.treatment_plan) : []
        },
        insights: r.insights_json ? JSON.parse(r.insights_json) : null
      }
    }));
  }

  async searchByTimeRange(timeRange) {
    const { start, end } = timeRange;
    
    const results = await this.env.DB.prepare(`
      SELECT tc.*, tj.created_at as recording_date
      FROM transcription_catalog tc
      JOIN transcription_jobs tj ON tc.job_id = tj.id
      WHERE tj.created_at >= ? AND tj.created_at <= ?
      ORDER BY tj.created_at DESC
      LIMIT 20
    `).bind(start.toISOString(), end.toISOString()).all();
    
    return (results.results || []).map(r => ({
      jobData: r,
      relevanceScore: 0.75,
      metadata: {
        text: r.full_text,
        conversationType: r.conversation_type,
        insights: r.insights_json ? JSON.parse(r.insights_json) : null,
        extractedMetadata: r.metadata_json ? JSON.parse(r.metadata_json) : null
      }
    }));
  }

  async rankResultsByRelevance(results, query, queryIntent) {
    // Score each result based on multiple factors
    const scoredResults = results.map(result => {
      let score = result.relevanceScore || 0.5;
      
      // Boost score for matching conversation type
      if (queryIntent.conversationType && 
          result.metadata?.conversationType === queryIntent.conversationType) {
        score += 0.2;
      }
      
      // Boost for recent recordings
      const daysSinceRecording = (Date.now() - new Date(result.jobData?.recording_date || 0)) / (1000 * 60 * 60 * 24);
      if (daysSinceRecording < 7) score += 0.1;
      else if (daysSinceRecording < 30) score += 0.05;
      
      // Boost for results with action items when task-related
      if (queryIntent.isTaskRelated && result.metadata?.actionItems?.length > 0) {
        score += 0.15;
      }
      
      // Boost for meeting records when meeting-related
      if (queryIntent.isMeetingRelated && result.metadata?.meetingInfo) {
        score += 0.15;
      }
      
      // Boost for medical records when health-related
      if (queryIntent.isMedicalRelated && result.metadata?.medicalInfo) {
        score += 0.15;
      }
      
      return { ...result, finalScore: Math.min(score, 1.0) };
    });
    
    // Sort by final score
    return scoredResults.sort((a, b) => b.finalScore - a.finalScore);
  }

  async generateDailyInsights(date) {
    // Get all recordings for the day
    const recordings = await this.env.DB.prepare(`
      SELECT tc.*, tj.created_at
      FROM transcription_catalog tc
      JOIN transcription_jobs tj ON tc.job_id = tj.id
      WHERE DATE(tj.created_at) = ?
    `).bind(date).all();
    
    if (!recordings.results || recordings.results.length === 0) {
      return null;
    }
    
    // Aggregate topics
    const topicCounts = {};
    const peopleCounts = {};
    const placesCounts = {};
    let totalDuration = 0;
    let totalWords = 0;
    
    for (const recording of recordings.results) {
      totalDuration += recording.duration_seconds || 0;
      totalWords += recording.word_count || 0;
      
      // Count topics
      const topics = JSON.parse(recording.topics || '[]');
      topics.forEach(topic => {
        topicCounts[topic] = (topicCounts[topic] || 0) + 1;
      });
      
      // Count entities
      const entities = JSON.parse(recording.entities || '{}');
      (entities.people || []).forEach(person => {
        peopleCounts[person] = (peopleCounts[person] || 0) + 1;
      });
      (entities.places || []).forEach(place => {
        placesCounts[place] = (placesCounts[place] || 0) + 1;
      });
    }
    
    // Get top items
    const topTopics = Object.entries(topicCounts)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 5)
      .map(([topic]) => topic);
    
    const topPeople = Object.entries(peopleCounts)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 5)
      .map(([person]) => person);
    
    const topPlaces = Object.entries(placesCounts)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 5)
      .map(([place]) => place);
    
    // Generate summary
    const summary = await this.generateDailySummary(recordings.results, topTopics, topPeople);
    
    // Store insights
    await this.env.DB.prepare(`
      INSERT OR REPLACE INTO daily_insights (
        date, total_recordings, total_duration_seconds, 
        total_words, top_topics, top_people, top_places, summary
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      date,
      recordings.results.length,
      totalDuration,
      totalWords,
      JSON.stringify(topTopics),
      JSON.stringify(topPeople),
      JSON.stringify(topPlaces),
      summary
    ).run();
    
    return {
      date,
      recordingCount: recordings.results.length,
      totalDuration,
      totalWords,
      topTopics,
      topPeople,
      topPlaces,
      summary
    };
  }

  async generateDailySummary(recordings, topTopics, topPeople) {
    const snippets = recordings.slice(0, 3).map(r => 
      r.full_text?.substring(0, 200)
    ).filter(Boolean).join(' ... ');
    
    const prompt = `Summarize this day's recordings in 2-3 sentences. 
    Main topics: ${topTopics.join(', ')}
    People mentioned: ${topPeople.join(', ')}
    Sample content: ${snippets}
    
    Summary:`;
    
    try {
      // Keep using 8B for quick insights generation
      const response = await this.env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
        prompt,
        max_tokens: 150,
        temperature: 0.7
      });
      
      return response.response || `Recorded ${recordings.length} sessions covering topics like ${topTopics.slice(0, 3).join(', ')}.`;
    } catch (error) {
      return `Recorded ${recordings.length} sessions covering topics like ${topTopics.slice(0, 3).join(', ')}.`;
    }
  }
}

export default ChatService;