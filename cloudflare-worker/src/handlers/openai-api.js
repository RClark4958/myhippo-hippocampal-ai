import ChatService from '../services/chat-service';
import TranscriptionProcessor from '../services/transcription-processor';
import { uuidv4 } from './utils';

/**
 * OpenAI-compatible API for LobeChat integration
 * Implements the Chat Completions API format
 */
export async function handleOpenAIRequest(request, env) {
  // Check for API key if configured
  if (env.API_KEY) {
    const authHeader = request.headers.get('Authorization');
    
    if (!authHeader) {
      return new Response(JSON.stringify({
        error: {
          message: 'Missing Authorization header',
          type: 'invalid_request_error',
          code: 'missing_auth'
        }
      }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    // Support both "Bearer TOKEN" and "Bearer sk-TOKEN" formats
    const token = authHeader.replace('Bearer ', '').replace('sk-', '');
    
    if (token !== env.API_KEY) {
      return new Response(JSON.stringify({
        error: {
          message: 'Invalid API key',
          type: 'invalid_request_error',
          code: 'invalid_api_key'
        }
      }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  }
  
  const url = new URL(request.url);
  const path = url.pathname;
  
  // OpenAI Chat Completions endpoint
  if (path === '/v1/chat/completions' && request.method === 'POST') {
    return handleChatCompletions(request, env);
  }
  
  // Models endpoint (required by LobeChat)
  if (path === '/v1/models' && request.method === 'GET') {
    return handleModels();
  }
  
  return new Response('Not Found', { status: 404 });
}

async function handleChatCompletions(request, env) {
  try {
    const body = await request.json();
    const {
      messages,
      model = 'myhippo-rag',
      temperature = 0.7,
      max_tokens = 500,
      stream = false,
      user = 'default'
    } = body;
    
    if (!messages || messages.length === 0) {
      return new Response(JSON.stringify({
        error: {
          message: 'Messages array is required',
          type: 'invalid_request_error',
          code: 'messages_required'
        }
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    // Get or create session
    const chatService = new ChatService(env);
    const processor = new TranscriptionProcessor(env);
    
    // Extract the last user message for context search
    const lastUserMessage = messages.filter(m => m.role === 'user').pop();
    if (!lastUserMessage) {
      return new Response(JSON.stringify({
        error: {
          message: 'No user message found',
          type: 'invalid_request_error'
        }
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    // Search for relevant context from transcriptions
    const context = await processor.searchTranscriptions(lastUserMessage.content, 5);
    
    // Build context-enhanced prompt
    const systemPrompt = messages.find(m => m.role === 'system')?.content || 
      `You are MyHippo Assistant, an AI that helps users explore and understand their personal audio recordings. 
      You have access to transcriptions of their daily recordings and can help them find information, 
      identify patterns, and gain insights from their documented life.`;
    
    const contextText = context.map(c => {
      const date = c.jobData?.recording_date ? 
        new Date(c.jobData.recording_date).toLocaleDateString() : 'Unknown date';
      return `[Recording from ${date}]: ${c.metadata?.text || ''}`;
    }).join('\n\n');
    
    // Create enhanced prompt with context
    const enhancedMessages = [
      { role: 'system', content: systemPrompt },
      ...messages.filter(m => m.role !== 'system').slice(0, -1), // Include conversation history
      {
        role: 'user',
        content: `${lastUserMessage.content}

${contextText ? `\nRelevant context from your recordings:\n${contextText}` : ''}`
      }
    ];
    
    // Generate response
    const response = await generateAIResponse(enhancedMessages, env, {
      temperature,
      max_tokens,
      model
    });
    
    // Format as OpenAI response
    const completionId = `chatcmpl-${uuidv4()}`;
    const created = Math.floor(Date.now() / 1000);
    
    if (stream) {
      // Return streaming response for LobeChat
      return createStreamingResponse(response, completionId, created, model);
    }
    
    return new Response(JSON.stringify({
      id: completionId,
      object: 'chat.completion',
      created,
      model,
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content: response
        },
        finish_reason: 'stop'
      }],
      usage: {
        prompt_tokens: estimateTokens(enhancedMessages),
        completion_tokens: estimateTokens([{ content: response }]),
        total_tokens: estimateTokens(enhancedMessages) + estimateTokens([{ content: response }])
      }
    }), {
      headers: { 
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
      }
    });
    
  } catch (error) {
    console.error('OpenAI API error:', error);
    return new Response(JSON.stringify({
      error: {
        message: error.message || 'Internal server error',
        type: 'internal_error',
        code: 'internal_error'
      }
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

async function generateAIResponse(messages, env, options) {
  try {
    // Use Cloudflare AI with Llama model
    const prompt = messages.map(m => {
      if (m.role === 'system') return `System: ${m.content}`;
      if (m.role === 'user') return `User: ${m.content}`;
      if (m.role === 'assistant') return `Assistant: ${m.content}`;
      return '';
    }).join('\n\n');
    
    // Use 70B model for LobeChat responses
    const response = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
      prompt: prompt + '\n\nAssistant:',
      max_tokens: options.max_tokens || 500,
      temperature: options.temperature || 0.7
    });
    
    return response.response || 'I apologize, but I was unable to generate a response. Please try again.';
  } catch (error) {
    console.error('AI generation error:', error);
    
    // Fallback response
    return 'I encountered an error while processing your request. Please try again or rephrase your question.';
  }
}

function createStreamingResponse(content, completionId, created, model) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      // Send initial chunk
      const chunk = {
        id: completionId,
        object: 'chat.completion.chunk',
        created,
        model,
        choices: [{
          index: 0,
          delta: { role: 'assistant', content: '' },
          finish_reason: null
        }]
      };
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
      
      // Stream content in chunks
      const words = content.split(' ');
      for (let i = 0; i < words.length; i += 5) {
        const chunkContent = words.slice(i, i + 5).join(' ') + ' ';
        const dataChunk = {
          id: completionId,
          object: 'chat.completion.chunk',
          created,
          model,
          choices: [{
            index: 0,
            delta: { content: chunkContent },
            finish_reason: null
          }]
        };
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(dataChunk)}\n\n`));
        
        // Small delay to simulate streaming
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      
      // Send final chunk
      const finalChunk = {
        id: completionId,
        object: 'chat.completion.chunk',
        created,
        model,
        choices: [{
          index: 0,
          delta: {},
          finish_reason: 'stop'
        }]
      };
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(finalChunk)}\n\n`));
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    }
  });
  
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    }
  });
}

async function handleModels() {
  return new Response(JSON.stringify({
    object: 'list',
    data: [
      {
        id: 'myhippo-rag',
        object: 'model',
        created: Math.floor(Date.now() / 1000),
        owned_by: 'myhippo',
        permission: [],
        root: 'myhippo-rag',
        parent: null
      },
      {
        id: 'myhippo-rag-extended',
        object: 'model',
        created: Math.floor(Date.now() / 1000),
        owned_by: 'myhippo',
        permission: [],
        root: 'myhippo-rag-extended',
        parent: null
      }
    ]
  }), {
    headers: { 
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    }
  });
}

function estimateTokens(messages) {
  // Simple token estimation (4 chars ≈ 1 token)
  const text = messages.map(m => m.content || '').join(' ');
  return Math.ceil(text.length / 4);
}

