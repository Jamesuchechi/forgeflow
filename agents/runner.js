/**
 * ForgeFlow — Gemini Agent Runner
 *
 * Handles all Gemini API interactions for agent reasoning.
 * Each agent passes its system prompt, context, and task description.
 */

import { config } from '../config.js';
import { logger } from '../api/logger.js';

const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${config.gemini.model}:generateContent`;

export class AgentRunner {
  constructor(agentType) {
    this.agentType = agentType;
  }

  /**
   * Run the agent with a system prompt and user context.
   * Returns parsed JSON if outputSchema is provided, raw text otherwise.
   */
  async run({ systemPrompt, userPrompt, outputSchema = null }) {
    const messages = [
      { role: 'user', parts: [{ text: userPrompt }] },
    ];

    const body = {
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: messages,
      generationConfig: {
        temperature: config.gemini.temperature,
        maxOutputTokens: config.gemini.maxTokens,
        ...(outputSchema ? {
          responseMimeType: 'application/json',
          responseSchema: outputSchema,
        } : {}),
      },
    };

    logger.debug(`[${this.agentType}] Running Gemini agent`);

    const response = await fetch(`${GEMINI_API_URL}?key=${config.gemini.apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Gemini API error for ${this.agentType}: ${err}`);
    }

    const data = await response.json();

    if (!data.candidates?.[0]?.content?.parts?.[0]?.text) {
      throw new Error(`Empty response from Gemini for ${this.agentType}`);
    }

    const rawText = data.candidates[0].content.parts[0].text;

    if (outputSchema) {
      try {
        return JSON.parse(rawText);
      } catch (err) {
        logger.error(`[${this.agentType}] Failed to parse JSON response`, { rawText: rawText.slice(0, 200) });
        throw new Error(`Agent ${this.agentType} returned invalid JSON`);
      }
    }

    return rawText;
  }

  /**
   * Run a structured reasoning chain: think step by step, then output JSON.
   * Useful for complex agents that need intermediate reasoning.
   */
  async runWithReasoning({ systemPrompt, userPrompt, outputSchema }) {
    const thinkingPrompt = `${userPrompt}

Think through this step by step before giving your final answer.
After your reasoning, output your final answer as a JSON object matching the required schema.`;

    return this.run({ systemPrompt, userPrompt: thinkingPrompt, outputSchema });
  }
}
