/**
 * Deepgram Configuration Management
 * Manages custom topics, intents, keyterms, and other Deepgram-specific settings
 */

export const DEFAULT_DEEPGRAM_CONFIG = {
  // Core features (always enabled)
  core: {
    model: 'nova-2',
    language: 'en',
    diarize: true,
    punctuate: true,
    paragraphs: true,
    utterances: true,
    smart_format: true
  },
  
  // Audio Intelligence features
  intelligence: {
    summarize: true,
    topics: true,
    intents: true,
    detect_entities: true,
    sentiment: true
  },
  
  // Domain-specific configurations
  domains: {
    medical: {
      customTopics: [
        'symptoms', 'diagnosis', 'treatment', 'medication', 'vital signs',
        'patient history', 'allergies', 'side effects', 'dosage', 'appointment',
        'test results', 'referral', 'insurance', 'medical history', 'procedures'
      ],
      customIntents: [
        'schedule_appointment', 'request_prescription', 'describe_symptoms',
        'request_test', 'discuss_results', 'seek_referral', 'update_medical_history',
        'report_side_effects', 'request_refill', 'emergency_concern'
      ],
      keyterms: [
        'patient', 'doctor', 'medication', 'prescription', 'diagnosis',
        'symptom', 'treatment', 'therapy', 'surgery', 'examination',
        'blood pressure', 'temperature', 'heart rate', 'pain level'
      ],
      searchTerms: [
        'chest pain', 'shortness of breath', 'allergic reaction',
        'emergency', 'urgent', 'critical'
      ],
      enableRedaction: true,
      redactionTypes: 'pci,ssn,numbers,email,phone_number,medical_record'
    },
    
    business: {
      customTopics: [
        'action items', 'decisions', 'budget', 'timeline', 'deliverables',
        'milestones', 'risks', 'dependencies', 'resources', 'stakeholders',
        'kpis', 'metrics', 'goals', 'objectives', 'strategy'
      ],
      customIntents: [
        'assign_task', 'make_decision', 'schedule_followup', 'request_approval',
        'provide_update', 'raise_concern', 'suggest_solution', 'set_deadline',
        'allocate_resources', 'escalate_issue'
      ],
      keyterms: [
        'deadline', 'budget', 'milestone', 'deliverable', 'stakeholder',
        'project', 'sprint', 'backlog', 'roadmap', 'quarter',
        'revenue', 'cost', 'roi', 'kpi', 'target'
      ],
      searchTerms: [
        'action item', 'follow up', 'by when', 'who will',
        'decision', 'approved', 'rejected', 'pending'
      ],
      enableRedaction: false,
      redactionTypes: 'pci,ssn'
    },
    
    personal: {
      customTopics: [
        'reminder', 'todo', 'idea', 'thought', 'plan',
        'goal', 'habit', 'reflection', 'gratitude', 'learning',
        'workout', 'meal', 'shopping', 'travel', 'hobby'
      ],
      customIntents: [
        'set_reminder', 'create_todo', 'note_idea', 'plan_activity',
        'track_habit', 'reflect_on_day', 'set_goal', 'make_list',
        'schedule_event', 'record_thought'
      ],
      keyterms: [
        'remember', 'important', 'todo', 'reminder', 'idea',
        'tomorrow', 'next week', 'don\'t forget', 'need to', 'should'
      ],
      searchTerms: [
        'important', 'urgent', 'remember', 'don\'t forget',
        'todo', 'idea', 'plan'
      ],
      enableRedaction: false,
      redactionTypes: ''
    },
    
    education: {
      customTopics: [
        'lecture', 'lesson', 'concept', 'theory', 'practice',
        'homework', 'assignment', 'exam', 'quiz', 'project',
        'research', 'thesis', 'discussion', 'question', 'answer'
      ],
      customIntents: [
        'explain_concept', 'ask_question', 'provide_example', 'summarize_lesson',
        'assign_homework', 'schedule_exam', 'discuss_topic', 'clarify_doubt',
        'present_research', 'review_material'
      ],
      keyterms: [
        'professor', 'student', 'lecture', 'exam', 'assignment',
        'deadline', 'syllabus', 'curriculum', 'grade', 'credit',
        'semester', 'course', 'textbook', 'chapter', 'topic'
      ],
      searchTerms: [
        'exam date', 'assignment due', 'important concept',
        'key point', 'remember for test', 'study this'
      ],
      enableRedaction: false,
      redactionTypes: 'ssn'
    },
    
    legal: {
      customTopics: [
        'contract', 'agreement', 'clause', 'terms', 'conditions',
        'liability', 'obligation', 'rights', 'dispute', 'settlement',
        'compliance', 'regulation', 'statute', 'precedent', 'jurisdiction'
      ],
      customIntents: [
        'review_contract', 'negotiate_terms', 'file_claim', 'seek_advice',
        'document_agreement', 'dispute_claim', 'ensure_compliance', 'cite_precedent',
        'draft_document', 'schedule_hearing'
      ],
      keyterms: [
        'plaintiff', 'defendant', 'attorney', 'judge', 'court',
        'testimony', 'evidence', 'witness', 'verdict', 'settlement',
        'contract', 'agreement', 'clause', 'provision', 'amendment'
      ],
      searchTerms: [
        'legal obligation', 'contractual requirement', 'compliance issue',
        'dispute', 'violation', 'breach', 'liability'
      ],
      enableRedaction: true,
      redactionTypes: 'pci,ssn,numbers,email,phone_number,address'
    }
  }
};

/**
 * Get configuration for a specific domain
 */
export function getDomainConfig(domain) {
  return DEFAULT_DEEPGRAM_CONFIG.domains[domain] || DEFAULT_DEEPGRAM_CONFIG.domains.personal;
}

/**
 * Detect domain from audio file path or metadata
 */
export function detectDomain(audioKey, metadata = {}) {
  const path = audioKey.toLowerCase();
  
  // Check metadata first
  if (metadata.domain) {
    return metadata.domain;
  }
  
  // Check path patterns
  if (path.includes('medical') || path.includes('health') || path.includes('doctor')) {
    return 'medical';
  }
  if (path.includes('meeting') || path.includes('business') || path.includes('work')) {
    return 'business';
  }
  if (path.includes('education') || path.includes('lecture') || path.includes('class')) {
    return 'education';
  }
  if (path.includes('legal') || path.includes('contract') || path.includes('court')) {
    return 'legal';
  }
  if (path.includes('personal') || path.includes('note') || path.includes('diary')) {
    return 'personal';
  }
  
  // Default to personal for unknown domains
  return 'personal';
}

/**
 * Merge user configuration with domain defaults
 */
export function mergeConfigurations(domainConfig, userConfig = {}) {
  return {
    customTopics: [
      ...(domainConfig.customTopics || []),
      ...(userConfig.customTopics || [])
    ],
    customIntents: [
      ...(domainConfig.customIntents || []),
      ...(userConfig.customIntents || [])
    ],
    keyterms: [
      ...(domainConfig.keyterms || []),
      ...(userConfig.keyterms || [])
    ],
    searchTerms: [
      ...(domainConfig.searchTerms || []),
      ...(userConfig.searchTerms || [])
    ],
    enableRedaction: userConfig.enableRedaction !== undefined ? 
      userConfig.enableRedaction : domainConfig.enableRedaction,
    redactionTypes: userConfig.redactionTypes || domainConfig.redactionTypes
  };
}

/**
 * Build Deepgram API parameters from configuration
 */
export function buildDeepgramParams(config) {
  const params = new URLSearchParams();
  
  // Core features
  Object.entries(DEFAULT_DEEPGRAM_CONFIG.core).forEach(([key, value]) => {
    params.set(key, value.toString());
  });
  
  // Intelligence features
  Object.entries(DEFAULT_DEEPGRAM_CONFIG.intelligence).forEach(([key, value]) => {
    params.set(key, value.toString());
  });
  
  // Custom configuration
  if (config.customTopics?.length > 0) {
    // Limit to 50 topics as per Deepgram limits
    const topics = config.customTopics.slice(0, 50).join(',');
    params.set('custom_topics', topics);
  }
  
  if (config.customIntents?.length > 0) {
    // Limit to 50 intents
    const intents = config.customIntents.slice(0, 50).join(',');
    params.set('custom_intents', intents);
  }
  
  // Keyterms (up to 100 per request)
  if (config.keyterms?.length > 0) {
    config.keyterms.slice(0, 100).forEach(term => {
      params.append('keyterm', term);
    });
  }
  
  // Search terms
  if (config.searchTerms?.length > 0) {
    config.searchTerms.forEach(term => {
      params.append('search', term);
    });
  }
  
  // Redaction
  if (config.enableRedaction && config.redactionTypes) {
    params.set('redact', config.redactionTypes);
  }
  
  return params;
}

/**
 * Store user configuration in KV
 */
export async function storeUserConfig(env, userId, config) {
  const key = `deepgram_config_${userId}`;
  await env.CACHE.put(key, JSON.stringify(config), {
    expirationTtl: 60 * 60 * 24 * 30 // 30 days
  });
}

/**
 * Retrieve user configuration from KV
 */
export async function getUserConfig(env, userId) {
  const key = `deepgram_config_${userId}`;
  const config = await env.CACHE.get(key, { type: 'json' });
  return config || {};
}