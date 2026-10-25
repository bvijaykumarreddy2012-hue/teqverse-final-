export interface GroundingSource {
  title: string;
  url: string;
}

export interface SearchAgentResult {
  answer: string;
  sources: GroundingSource[];
  searchQueries: string[];
  timestamp: string;
}

export async function queryGoogleSearchAgent(
  query: string,
  category?: string
): Promise<SearchAgentResult> {
  const response = await fetch('/api/v1/ai/search-agent/query', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ query, category })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || `Search agent request failed with status ${response.status}`);
  }

  return await response.json();
}
