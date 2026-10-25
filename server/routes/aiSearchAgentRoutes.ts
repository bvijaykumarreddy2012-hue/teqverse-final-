import { Router, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const router = Router();

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface SearchAgentResponse {
  answer: string;
  sources: GroundingSource[];
  searchQueries: string[];
  timestamp: string;
}

/**
 * POST /api/v1/ai/search-agent
 * Connects the app to real-time Google Search results using Gemini Search Grounding.
 * Discusses current events, cites recent news, and fact-checks information.
 */
router.post('/query', async (req: Request, res: Response) => {
  try {
    const { query, category } = req.body;

    if (!query || typeof query !== 'string' || !query.trim()) {
      return res.status(400).json({ error: 'Query is required' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server. Please check Settings > Secrets.',
        code: 'API_KEY_MISSING'
      });
    }

    const systemInstruction = `You are the TEQVERSE Live Intelligence & Fact-Checking Agent, powered by real-time Google Search.
Your role is to assist educational institutions, principals, teachers, administrators, and students with real-time news, current events, educational board circulars (CBSE, ICSE, State Boards, UGC, NCERT), government policies, and rigorous fact-checking.

Guidelines:
1. Always base your response on verified real-time Google Search data.
2. If asked to fact-check a claim or recent news, state clearly whether the claim is VERIFIED, FALSE, MISLEADING, or UNCONFIRMED, citing recent news or authoritative government sources.
3. Provide crisp, structured answers with bullet points and bold headers.
4. Always acknowledge and discuss recent developments and provide context on current events.`;

    const prompt = category 
      ? `[Category: ${category}]\n\nUser Question/Claim: ${query.trim()}`
      : query.trim();

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: {
        systemInstruction,
        tools: [{ googleSearch: {} }]
      }
    });

    const answer = response.text || 'No response generated.';
    
    // Extract grounding sources from Google Search results
    const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
    const sources: GroundingSource[] = [];

    if (groundingMetadata?.groundingChunks) {
      for (const chunk of groundingMetadata.groundingChunks) {
        if (chunk.web?.uri) {
          sources.push({
            title: chunk.web.title || new URL(chunk.web.uri).hostname,
            url: chunk.web.uri
          });
        }
      }
    }

    // Deduplicate sources by URL
    const uniqueSources = sources.filter((s, idx, self) => 
      idx === self.findIndex(t => t.url === s.url)
    );

    const searchQueries: string[] = groundingMetadata?.webSearchQueries || [];

    const result: SearchAgentResponse = {
      answer,
      sources: uniqueSources,
      searchQueries,
      timestamp: new Date().toISOString()
    };

    return res.json(result);
  } catch (error: any) {
    console.error('[AI Search Agent Error]:', error);
    return res.status(500).json({
      error: error?.message || 'Failed to query real-time Google Search agent',
      code: 'SEARCH_AGENT_FAILED'
    });
  }
});

export default router;
