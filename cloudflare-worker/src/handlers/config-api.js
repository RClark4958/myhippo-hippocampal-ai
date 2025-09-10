/**
 * Configuration API Handler
 * Manages user-specific Deepgram configurations
 */

import { 
  getUserConfig, 
  storeUserConfig, 
  getDomainConfig,
  DEFAULT_DEEPGRAM_CONFIG 
} from '../config/deepgram-config';

/**
 * Get current configuration for user
 */
export async function getConfiguration(request, env) {
  try {
    const url = new URL(request.url);
    const userId = url.searchParams.get('userId') || 'default';
    
    // Get user configuration
    const userConfig = await getUserConfig(env, userId);
    
    // Get available domains
    const domains = Object.keys(DEFAULT_DEEPGRAM_CONFIG.domains);
    
    return new Response(JSON.stringify({
      success: true,
      userConfig,
      availableDomains: domains,
      domainConfigs: DEFAULT_DEEPGRAM_CONFIG.domains,
      coreFeatures: DEFAULT_DEEPGRAM_CONFIG.core,
      intelligenceFeatures: DEFAULT_DEEPGRAM_CONFIG.intelligence
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Error getting configuration:', error);
    return new Response(JSON.stringify({
      success: false,
      error: error.message
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * Update user configuration
 */
export async function updateConfiguration(request, env) {
  try {
    const data = await request.json();
    const { userId = 'default', config } = data;
    
    // Validate configuration
    if (!config || typeof config !== 'object') {
      return new Response(JSON.stringify({
        success: false,
        error: 'Invalid configuration object'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    // Validate arrays
    const arrayFields = ['customTopics', 'customIntents', 'keyterms', 'searchTerms'];
    for (const field of arrayFields) {
      if (config[field] && !Array.isArray(config[field])) {
        return new Response(JSON.stringify({
          success: false,
          error: `${field} must be an array`
        }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }
    
    // Store configuration
    await storeUserConfig(env, userId, config);
    
    return new Response(JSON.stringify({
      success: true,
      message: 'Configuration updated successfully',
      config
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Error updating configuration:', error);
    return new Response(JSON.stringify({
      success: false,
      error: error.message
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * Add custom topics to user configuration
 */
export async function addCustomTopics(request, env) {
  try {
    const data = await request.json();
    const { userId = 'default', topics } = data;
    
    if (!Array.isArray(topics)) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Topics must be an array'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    // Get existing configuration
    const existingConfig = await getUserConfig(env, userId);
    
    // Add new topics (avoid duplicates)
    const currentTopics = existingConfig.customTopics || [];
    const newTopics = [...new Set([...currentTopics, ...topics])];
    
    // Update configuration
    existingConfig.customTopics = newTopics.slice(0, 50); // Limit to 50 topics
    await storeUserConfig(env, userId, existingConfig);
    
    return new Response(JSON.stringify({
      success: true,
      message: 'Topics added successfully',
      customTopics: existingConfig.customTopics
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Error adding topics:', error);
    return new Response(JSON.stringify({
      success: false,
      error: error.message
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * Add custom intents to user configuration
 */
export async function addCustomIntents(request, env) {
  try {
    const data = await request.json();
    const { userId = 'default', intents } = data;
    
    if (!Array.isArray(intents)) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Intents must be an array'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    // Get existing configuration
    const existingConfig = await getUserConfig(env, userId);
    
    // Add new intents (avoid duplicates)
    const currentIntents = existingConfig.customIntents || [];
    const newIntents = [...new Set([...currentIntents, ...intents])];
    
    // Update configuration
    existingConfig.customIntents = newIntents.slice(0, 50); // Limit to 50 intents
    await storeUserConfig(env, userId, existingConfig);
    
    return new Response(JSON.stringify({
      success: true,
      message: 'Intents added successfully',
      customIntents: existingConfig.customIntents
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Error adding intents:', error);
    return new Response(JSON.stringify({
      success: false,
      error: error.message
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * Add keyterms for better recognition
 */
export async function addKeyterms(request, env) {
  try {
    const data = await request.json();
    const { userId = 'default', keyterms } = data;
    
    if (!Array.isArray(keyterms)) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Keyterms must be an array'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    // Get existing configuration
    const existingConfig = await getUserConfig(env, userId);
    
    // Add new keyterms (avoid duplicates)
    const currentKeyterms = existingConfig.keyterms || [];
    const newKeyterms = [...new Set([...currentKeyterms, ...keyterms])];
    
    // Update configuration
    existingConfig.keyterms = newKeyterms.slice(0, 100); // Limit to 100 keyterms
    await storeUserConfig(env, userId, existingConfig);
    
    return new Response(JSON.stringify({
      success: true,
      message: 'Keyterms added successfully',
      keyterms: existingConfig.keyterms
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Error adding keyterms:', error);
    return new Response(JSON.stringify({
      success: false,
      error: error.message
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * Set domain-specific configuration
 */
export async function setDomain(request, env) {
  try {
    const data = await request.json();
    const { userId = 'default', domain } = data;
    
    // Get domain configuration
    const domainConfig = getDomainConfig(domain);
    
    if (!domainConfig) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Invalid domain'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    // Get existing user configuration
    const existingConfig = await getUserConfig(env, userId);
    
    // Merge domain config with user config
    const mergedConfig = {
      ...existingConfig,
      domain,
      ...domainConfig
    };
    
    // Store updated configuration
    await storeUserConfig(env, userId, mergedConfig);
    
    return new Response(JSON.stringify({
      success: true,
      message: `Domain set to ${domain}`,
      config: mergedConfig
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Error setting domain:', error);
    return new Response(JSON.stringify({
      success: false,
      error: error.message
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

/**
 * Configure redaction settings
 */
export async function configureRedaction(request, env) {
  try {
    const data = await request.json();
    const { userId = 'default', enableRedaction, redactionTypes } = data;
    
    // Get existing configuration
    const existingConfig = await getUserConfig(env, userId);
    
    // Update redaction settings
    existingConfig.enableRedaction = enableRedaction;
    if (redactionTypes) {
      existingConfig.redactionTypes = redactionTypes;
    }
    
    // Store updated configuration
    await storeUserConfig(env, userId, existingConfig);
    
    return new Response(JSON.stringify({
      success: true,
      message: 'Redaction settings updated',
      enableRedaction: existingConfig.enableRedaction,
      redactionTypes: existingConfig.redactionTypes
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Error configuring redaction:', error);
    return new Response(JSON.stringify({
      success: false,
      error: error.message
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}