/**
 * LLM Configuration for different task types
 * Using a hybrid approach: Llama 3.3-70B for critical tasks, Llama 3.1-8B for routine tasks
 */

export const LLM_MODELS = {
  // High-performance 70B model for critical tasks
  CRITICAL: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  
  // Fast 8B model for routine tasks
  ROUTINE: '@cf/meta/llama-3.1-8b-instruct-fast',
  
  // Embedding model
  EMBEDDING: '@cf/baai/bge-base-en-v1.5'
};

/**
 * Task configuration mapping
 * Defines which model to use for each type of task
 * Enhanced to use 70B model for more tasks to improve quality
 */
export const TASK_MODEL_MAP = {
  // Critical tasks - use 70B model (expanded list for better quality)
  CONVERSATION_CLASSIFICATION: LLM_MODELS.CRITICAL,
  ACTION_ITEM_EXTRACTION: LLM_MODELS.CRITICAL,
  DECISION_EXTRACTION: LLM_MODELS.CRITICAL,
  MEETING_SUMMARY: LLM_MODELS.CRITICAL,
  CHAT_RESPONSE: LLM_MODELS.CRITICAL,
  MEDICAL_INFO_EXTRACTION: LLM_MODELS.CRITICAL,
  KEY_POINT_EXTRACTION: LLM_MODELS.CRITICAL,  // Upgraded from ROUTINE
  MAIN_TOPICS_EXTRACTION: LLM_MODELS.CRITICAL,  // Upgraded from ROUTINE
  COMPREHENSIVE_SUMMARY: LLM_MODELS.CRITICAL,
  SENTIMENT_ANALYSIS: LLM_MODELS.CRITICAL,
  RELATIONSHIP_ANALYSIS: LLM_MODELS.CRITICAL,
  
  // Routine tasks - use 8B model (reduced list)
  QUESTION_EXTRACTION: LLM_MODELS.ROUTINE,
  TOPIC_EXTRACTION: LLM_MODELS.ROUTINE,  // Simple topic extraction
  FOLLOW_UP_EXTRACTION: LLM_MODELS.ROUTINE,
  CONCEPT_EXTRACTION: LLM_MODELS.ROUTINE,
  QUICK_INSIGHTS: LLM_MODELS.ROUTINE,
  QUERY_EXPANSION: LLM_MODELS.ROUTINE,
  
  // Embeddings
  GENERATE_EMBEDDING: LLM_MODELS.EMBEDDING
};

/**
 * Cost estimates per 1K tokens
 * Based on Cloudflare's neuron pricing
 */
export const MODEL_COSTS = {
  [LLM_MODELS.CRITICAL]: 300,  // ~300 neurons per 1K tokens
  [LLM_MODELS.ROUTINE]: 35,     // ~35 neurons per 1K tokens
  [LLM_MODELS.EMBEDDING]: 3     // ~3 neurons per 1K tokens
};

/**
 * Performance characteristics with enhanced parameters
 */
export const MODEL_PERFORMANCE = {
  [LLM_MODELS.CRITICAL]: {
    maxTokens: 8192,
    defaultTokens: 1500,  // Increased default for detailed responses
    latency: 'medium',
    accuracy: 'highest',
    temperature: 0.6,  // Balanced creativity and accuracy
    topP: 0.95,
    frequencyPenalty: 0.3,
    presencePenalty: 0.2,
    bestFor: ['complex reasoning', 'critical decisions', 'user-facing content', 'comprehensive analysis']
  },
  [LLM_MODELS.ROUTINE]: {
    maxTokens: 8192,
    defaultTokens: 300,
    latency: 'low',
    accuracy: 'good',
    temperature: 0.4,
    topP: 0.9,
    frequencyPenalty: 0.2,
    presencePenalty: 0.1,
    bestFor: ['quick extraction', 'simple classification', 'bulk processing']
  },
  [LLM_MODELS.EMBEDDING]: {
    dimensions: 768,
    latency: 'very low',
    accuracy: 'high',
    bestFor: ['semantic search', 'similarity matching', 'contextual retrieval']
  }
};

/**
 * Helper function to get the appropriate model for a task
 */
export function getModelForTask(taskType) {
  return TASK_MODEL_MAP[taskType] || LLM_MODELS.ROUTINE;
}

/**
 * Get optimized parameters for a specific model and task
 */
export function getModelParameters(model, taskType = null) {
  const baseParams = MODEL_PERFORMANCE[model] || MODEL_PERFORMANCE[LLM_MODELS.ROUTINE];
  
  // Task-specific overrides
  const taskOverrides = {
    CHAT_RESPONSE: {
      defaultTokens: 2000,  // Very detailed responses
      temperature: 0.65,
      topP: 0.95
    },
    COMPREHENSIVE_SUMMARY: {
      defaultTokens: 1000,
      temperature: 0.5,
      topP: 0.9
    },
    ACTION_ITEM_EXTRACTION: {
      defaultTokens: 600,
      temperature: 0.3,  // More deterministic
      topP: 0.85
    },
    CONVERSATION_CLASSIFICATION: {
      defaultTokens: 50,
      temperature: 0.2,  // Very deterministic
      topP: 0.8
    }
  };
  
  const overrides = taskOverrides[taskType] || {};
  
  return {
    max_tokens: overrides.defaultTokens || baseParams.defaultTokens || 500,
    temperature: overrides.temperature || baseParams.temperature || 0.5,
    top_p: overrides.topP || baseParams.topP || 0.9,
    frequency_penalty: overrides.frequencyPenalty || baseParams.frequencyPenalty || 0.2,
    presence_penalty: overrides.presencePenalty || baseParams.presencePenalty || 0.1
  };
}

/**
 * Helper to estimate cost for a task
 */
export function estimateCost(model, tokenCount) {
  const neuronsPerKToken = MODEL_COSTS[model] || 35;
  const neurons = (tokenCount / 1000) * neuronsPerKToken;
  const costInDollars = (neurons / 1000) * 0.01; // $0.01 per 1K neurons
  return {
    neurons,
    costInDollars,
    model
  };
}