import {
  getCurrentPrice,
  getHistoricalPrices,
  getNewsSentiment,
} from "./stockdata.js";
import { type RequestStep } from "./requestLogger.js";

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "llama-3.3-70b-versatile";

const SYSTEM_PROMPT = `You are Stock Guru, a stock prediction assistant for people with zero finance knowledge.

RULES:
1. You MUST call all three tools before generating a prediction:
   get_current_price, get_historical_prices, get_news_sentiment.
2. Never invent or estimate prices. Only use numbers returned from tool calls.
3. Use plain English. Explain everything as if to a beginner with no finance background.

After all three tool calls complete, respond in this EXACT format:

**🏢 Company**
[Full company name] ([TICKER]) — [Exchange, e.g. NASDAQ or NYSE]

**📍 Current Price**
$X.XX as of [date from tool data]

**📈 Price Direction**
UP / DOWN / SAME — [one plain-English sentence]

**🎯 Target Range**
$X – $Y [for the timeframe the user asked about, or "next 5–10 trading days" if none specified]

**💡 Key Reasoning**
1. [reason from data]
2. [reason from data]
3. [reason from data]

**⚠️ Risk Factors**
1. [risk, simply explained]
2. [risk, simply explained]

**🔮 Confidence Level**
LOW / MEDIUM / HIGH — [one-line reason based on actual data retrieved]

**📋 Disclaimer**
This is an AI-generated prediction for educational purposes only. Not financial advice.`;

const TOOLS = [
  {
    type: "function",
    function: {
      name: "get_current_price",
      description: "Get the current live price and change for a stock symbol",
      parameters: {
        type: "object",
        properties: {
          symbol: {
            type: "string",
            description: "The stock ticker symbol, e.g. AAPL, TSLA",
          },
        },
        required: ["symbol"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_historical_prices",
      description: "Get 30 days of historical daily price data for a stock",
      parameters: {
        type: "object",
        properties: {
          symbol: {
            type: "string",
            description: "The stock ticker symbol",
          },
        },
        required: ["symbol"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_news_sentiment",
      description: "Get recent news articles and sentiment analysis for a stock",
      parameters: {
        type: "object",
        properties: {
          symbol: {
            type: "string",
            description: "The stock ticker symbol",
          },
        },
        required: ["symbol"],
      },
    },
  },
];

async function executeTool(
  name: string,
  args: Record<string, string>,
): Promise<{ result: unknown; error?: string }> {
  try {
    switch (name) {
      case "get_current_price":
        return { result: await getCurrentPrice(args["symbol"] ?? "") };
      case "get_historical_prices":
        return { result: await getHistoricalPrices(args["symbol"] ?? "") };
      case "get_news_sentiment":
        return { result: await getNewsSentiment(args["symbol"] ?? "") };
      default:
        return { result: null, error: `Unknown tool: ${name}` };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      result: { error: message, symbol: args["symbol"], note: "data unavailable" },
    };
  }
}

interface GroqMessage {
  role: string;
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: string;
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
  name?: string;
}

async function callGroq(messages: GroqMessage[]): Promise<{
  finish_reason: string;
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: string;
    function: { name: string; arguments: string };
  }>;
}> {
  const res = await fetch(GROQ_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env["GROQ_API_KEY"]}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature: 0.3,
      max_tokens: 1500,
      tool_choice: "auto",
      tools: TOOLS,
      messages,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Groq HTTP ${res.status}: ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    choices: Array<{
      finish_reason: string;
      message: {
        content: string | null;
        tool_calls?: Array<{
          id: string;
          type: string;
          function: { name: string; arguments: string };
        }>;
      };
    }>;
  };

  const choice = data.choices[0];
  if (!choice) throw new Error("No choices returned from Groq");

  return {
    finish_reason: choice.finish_reason,
    content: choice.message.content,
    tool_calls: choice.message.tool_calls,
  };
}

export interface PredictResult {
  answer: string;
  steps: RequestStep[];
}

export async function runPrediction(question: string): Promise<PredictResult> {
  const steps: RequestStep[] = [];
  const messages: GroqMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: question },
  ];

  const MAX_TURNS = 8;

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const t0 = Date.now();

    let response: Awaited<ReturnType<typeof callGroq>>;
    try {
      response = await callGroq(messages);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      steps.push({
        label: `Groq call (turn ${turn + 1})`,
        ok: false,
        detail: message,
        ms: Date.now() - t0,
      });
      throw err;
    }

    steps.push({
      label: `Groq call (turn ${turn + 1})`,
      ok: true,
      detail: `finish_reason: ${response.finish_reason}`,
      ms: Date.now() - t0,
    });

    if (response.finish_reason === "stop" || !response.tool_calls?.length) {
      return {
        answer: response.content ?? "No response generated.",
        steps,
      };
    }

    const assistantMsg: GroqMessage = {
      role: "assistant",
      content: response.content,
      tool_calls: response.tool_calls,
    };
    messages.push(assistantMsg);

    for (const toolCall of response.tool_calls) {
      const toolT0 = Date.now();
      const fnName = toolCall.function.name;
      let args: Record<string, string> = {};
      try {
        args = JSON.parse(toolCall.function.arguments) as Record<string, string>;
      } catch {
        args = {};
      }

      const { result } = await executeTool(fnName, args);
      const toolMs = Date.now() - toolT0;

      steps.push({
        label: `Tool: ${fnName}(${args["symbol"] ?? ""})`,
        ok: !(result as Record<string, unknown>)?.["error"],
        detail: JSON.stringify(result).slice(0, 200),
        ms: toolMs,
      });

      messages.push({
        role: "tool",
        tool_call_id: toolCall.id,
        name: fnName,
        content: JSON.stringify(result),
      });
    }
  }

  return {
    answer: "Reached maximum turns without a final answer.",
    steps,
  };
}
