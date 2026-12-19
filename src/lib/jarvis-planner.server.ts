import { GatewayError, streamResponse } from '@lovable.dev/ai-gateway';
import type { PlanningInput } from './jarvis/types';
import {
  buildPlanningPrompt,
  ModelPlanError,
  modelPlanJsonSchema,
  PLANNING_INSTRUCTIONS,
  type ModelPlanOutput,
} from './jarvis/agents/model-plan';

/** Asks the model for a specialist plan. The answer is returned as raw text:
 * the caller validates it before anything is stored or run. Provider detail
 * is logged on the server only. */
export async function requestModelPlan(input: PlanningInput, maxTasks: number): Promise<ModelPlanOutput> {
  try {
    const stream = await streamResponse({
      model: 'openai/gpt-6.1-sol',
      instructions: PLANNING_INSTRUCTIONS,
      input: [{ role: 'user', content: buildPlanningPrompt(input, maxTasks) }],
      text: {
        format: {
          type: 'json_schema',
          name: 'specialist_plan',
          schema: modelPlanJsonSchema(input.availableAgents),
          strict: true,
        },
      },
    });
    let text = '';
    let tokens = 0;
    for await (const event of stream) {
      if (event.type === 'response.output_text.delta') text += event.delta;
      else if (event.type === 'response.completed') tokens = event.response.usage?.total_tokens ?? 0;
    }
    return { text, tokens };
  } catch (error) {
    if (error instanceof GatewayError) {
      console.error('JARVIS model planning failed', error.toJSON());
      if (error.code === 'payment_required') throw new ModelPlanError('AI credits have run out.');
      if (error.code === 'rate_limited') throw new ModelPlanError('The AI service is busy.');
      throw new ModelPlanError('The AI service was unavailable.');
    }
    throw error;
  }
}
