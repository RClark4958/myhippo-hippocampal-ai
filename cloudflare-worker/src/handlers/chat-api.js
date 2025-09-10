import ChatService from '../services/chat-service';
import { uuidv4 } from './utils';

export async function handleChatRequest(request, env) {
  const chatService = new ChatService(env);
  const url = new URL(request.url);
  const path = url.pathname;
  
  // Chat endpoints
  if (path === '/api/chat/message' && request.method === 'POST') {
    return handleChatMessage(request, chatService);
  }
  
  if (path === '/api/chat/sessions' && request.method === 'GET') {
    return handleGetSessions(request, chatService);
  }
  
  if (path.startsWith('/api/chat/session/') && request.method === 'GET') {
    const sessionId = path.split('/').pop();
    return handleGetSessionMessages(sessionId, chatService);
  }
  
  if (path === '/api/chat/session' && request.method === 'POST') {
    return handleCreateSession(request, chatService);
  }
  
  if (path === '/api/insights/daily' && request.method === 'GET') {
    return handleDailyInsights(request, chatService);
  }
  
  if (path === '/api/search' && request.method === 'POST') {
    return handleSearch(request, chatService);
  }
  
  return new Response('Not Found', { status: 404 });
}

async function handleChatMessage(request, chatService) {
  try {
    const { sessionId, message, userId } = await request.json();
    
    if (!sessionId || !message) {
      return new Response(JSON.stringify({ 
        error: 'Session ID and message are required' 
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    // Process the message and get response with context
    const result = await chatService.processMessage(
      sessionId, 
      message, 
      userId || 'default'
    );
    
    return new Response(JSON.stringify({
      success: true,
      response: result.response,
      context: result.context,
      timestamp: new Date().toISOString()
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Chat message error:', error);
    return new Response(JSON.stringify({ 
      error: 'Failed to process message',
      details: error.message 
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

async function handleCreateSession(request, chatService) {
  try {
    const { userId, initialMessage } = await request.json();
    
    const sessionId = await chatService.createSession(
      userId || 'default',
      initialMessage || 'New conversation'
    );
    
    return new Response(JSON.stringify({
      success: true,
      sessionId,
      timestamp: new Date().toISOString()
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Create session error:', error);
    return new Response(JSON.stringify({ 
      error: 'Failed to create session',
      details: error.message 
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

async function handleGetSessions(request, chatService) {
  try {
    const url = new URL(request.url);
    const userId = url.searchParams.get('userId') || 'default';
    const limit = parseInt(url.searchParams.get('limit') || '20');
    
    const sessions = await chatService.getSessions(userId, limit);
    
    return new Response(JSON.stringify({
      success: true,
      sessions,
      count: sessions.length
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Get sessions error:', error);
    return new Response(JSON.stringify({ 
      error: 'Failed to retrieve sessions',
      details: error.message 
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

async function handleGetSessionMessages(sessionId, chatService) {
  try {
    const messages = await chatService.getSessionMessages(sessionId);
    
    return new Response(JSON.stringify({
      success: true,
      sessionId,
      messages,
      count: messages.length
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Get messages error:', error);
    return new Response(JSON.stringify({ 
      error: 'Failed to retrieve messages',
      details: error.message 
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

async function handleDailyInsights(request, chatService) {
  try {
    const url = new URL(request.url);
    const date = url.searchParams.get('date') || new Date().toISOString().split('T')[0];
    
    const insights = await chatService.generateDailyInsights(date);
    
    if (!insights) {
      return new Response(JSON.stringify({
        success: false,
        message: 'No recordings found for this date'
      }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    return new Response(JSON.stringify({
      success: true,
      insights
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Daily insights error:', error);
    return new Response(JSON.stringify({ 
      error: 'Failed to generate insights',
      details: error.message 
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

async function handleSearch(request, chatService) {
  try {
    const { query, limit } = await request.json();
    
    if (!query) {
      return new Response(JSON.stringify({ 
        error: 'Search query is required' 
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    const results = await chatService.findRelevantContext(query, limit || 10);
    
    return new Response(JSON.stringify({
      success: true,
      query,
      results: results.map(r => ({
        jobId: r.jobData?.job_id,
        date: r.jobData?.recording_date,
        snippet: r.metadata?.text?.substring(0, 500),
        relevance: r.relevanceScore,
        topics: JSON.parse(r.jobData?.topics || '[]'),
        entities: JSON.parse(r.jobData?.entities || '{}')
      })),
      count: results.length
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Search error:', error);
    return new Response(JSON.stringify({ 
      error: 'Search failed',
      details: error.message 
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

export { ChatService };