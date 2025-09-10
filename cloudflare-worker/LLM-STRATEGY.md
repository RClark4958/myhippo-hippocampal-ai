# LLM Strategy for MyHippo Transcription System

## Overview
The system uses a hybrid approach with two Llama models to balance performance, accuracy, and cost:
- **Llama 3.3-70B** for critical tasks requiring high accuracy
- **Llama 3.1-8B** for routine tasks where speed is prioritized

## Model Usage by Task

### Critical Tasks (Llama 3.3-70B)
These tasks directly impact user experience and data accuracy:

1. **Conversation Classification**
   - Determines how the entire transcript is processed
   - Affects which extraction methods are used
   - Cost: ~$0.003 per classification

2. **Action Item Extraction**
   - Critical for task tracking and follow-ups
   - Must be accurate to avoid missing important tasks
   - Cost: ~$0.009 per transcript

3. **Decision Extraction**
   - Important for accountability and record-keeping
   - Used for meeting minutes and documentation
   - Cost: ~$0.006 per transcript

4. **Meeting Summaries**
   - Primary reference for past conversations
   - Must capture all important points accurately
   - Cost: ~$0.009 per summary

5. **Chat Responses (LobeChat)**
   - Direct user interaction
   - Quality directly affects user satisfaction
   - Cost: ~$0.015 per response

6. **Medical Information Extraction**
   - Critical for health records
   - Requires highest accuracy for safety
   - Cost: ~$0.006 per consultation

### Routine Tasks (Llama 3.1-8B)
These tasks are performed frequently and benefit from faster processing:

1. **Key Point Extraction**
   - Supporting information, not primary reference
   - Cost: ~$0.0008 per transcript

2. **Question Detection**
   - Used for conversation flow analysis
   - Cost: ~$0.0005 per transcript

3. **Topic Extraction**
   - Supplements Deepgram's topic detection
   - Cost: ~$0.0005 per transcript

4. **Concept Extraction (per chunk)**
   - Used for embedding enhancement
   - Cost: ~$0.0001 per chunk

5. **Quick Insights**
   - Background analysis and patterns
   - Cost: ~$0.0005 per analysis

## Cost Analysis

### Per Transcript Estimates
Assuming a typical 30-minute meeting transcript:

| Task | Model | Tokens | Cost |
|------|-------|--------|------|
| Classification | 70B | 1000 | $0.003 |
| Action Items | 70B | 3000 | $0.009 |
| Decisions | 70B | 2000 | $0.006 |
| Summary | 70B | 3000 | $0.009 |
| Key Points | 8B | 2500 | $0.0008 |
| Questions | 8B | 1500 | $0.0005 |
| Topics | 8B | 1500 | $0.0005 |
| Concepts (20 chunks) | 8B | 1000 | $0.0003 |
| **Total** | | | **~$0.029** |

### Daily Cost Projections
- 10 transcripts/day: ~$0.29
- 50 transcripts/day: ~$1.45
- 100 transcripts/day: ~$2.90

### Chat Query Costs
- Per LobeChat query: ~$0.015
- 100 queries/day: ~$1.50

## Performance Characteristics

### Llama 3.3-70B
- **Latency**: 2-4 seconds per request
- **Accuracy**: Highest available
- **Context**: 8K tokens
- **Best for**: Complex reasoning, nuanced understanding

### Llama 3.1-8B
- **Latency**: 0.5-1 second per request
- **Accuracy**: Good for structured extraction
- **Context**: 8K tokens
- **Best for**: Speed-critical bulk operations

## Optimization Strategies

1. **Batch Processing**: Group routine tasks together
2. **Caching**: Store frequently accessed summaries
3. **Progressive Enhancement**: Start with 8B, upgrade to 70B if needed
4. **Time-based Routing**: Use 70B during business hours, 8B overnight

## Monitoring Recommendations

Track these metrics to optimize model usage:
- Cost per transcript type
- Response quality scores
- User satisfaction with chat responses
- Action item extraction accuracy
- False positive rate in classifications

## Future Considerations

1. **Fine-tuning Options**: When available, fine-tune 8B model for specific tasks
2. **Model Updates**: Monitor for new model releases (Llama 4, etc.)
3. **Cost Thresholds**: Set alerts for daily/monthly cost limits
4. **Quality Metrics**: Implement automated quality checks

## Configuration

Model selection is centralized in `/src/config/llm-config.js`. To adjust which model is used for a task, update the `TASK_MODEL_MAP` object.