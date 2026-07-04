import { ENV } from "./env";

export type Role = "system" | "user" | "assistant" | "tool" | "function";

export type TextContent = {
  type: "text";
  text: string;
};

export type ImageContent = {
  type: "image_url";
  image_url: {
    url: string;
    detail?: "auto" | "low" | "high";
  };
};

export type FileContent = {
  type: "file_url";
  file_url: {
    url: string;
    mime_type?: "audio/mpeg" | "audio/wav" | "application/pdf" | "audio/mp4" | "video/mp4" ;
  };
};

export type MessageContent = string | TextContent | ImageContent | FileContent;

export type Message = {
  role: Role;
  content: MessageContent | MessageContent[];
  name?: string;
  tool_call_id?: string;
};

export type Tool = {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
};

export type ToolChoicePrimitive = "none" | "auto" | "required";
export type ToolChoiceByName = { name: string };
export type ToolChoiceExplicit = {
  type: "function";
  function: {
    name: string;
  };
};

export type ToolChoice =
  | ToolChoicePrimitive
  | ToolChoiceByName
  | ToolChoiceExplicit;

export type InvokeParams = {
  messages: Message[];
  tools?: Tool[];
  toolChoice?: ToolChoice;
  tool_choice?: ToolChoice;
  maxTokens?: number;
  max_tokens?: number;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
  thinkingBudget?: number; // 自訂 thinking budget tokens（預設 128，圖片辨識建議用 2048+）
};

export type ToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

export type InvokeResult = {
  id: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: Role;
      content: string | Array<TextContent | ImageContent | FileContent>;
      tool_calls?: ToolCall[];
    };
    finish_reason: string | null;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
};

export type JsonSchema = {
  name: string;
  schema: Record<string, unknown>;
  strict?: boolean;
};

export type OutputSchema = JsonSchema;

export type ResponseFormat =
  | { type: "text" }
  | { type: "json_object" }
  | { type: "json_schema"; json_schema: JsonSchema };

const ensureArray = (
  value: MessageContent | MessageContent[]
): MessageContent[] => (Array.isArray(value) ? value : [value]);

const normalizeContentPart = (
  part: MessageContent
): TextContent | ImageContent | FileContent => {
  if (typeof part === "string") {
    return { type: "text", text: part };
  }

  if (part.type === "text") {
    return part;
  }

  if (part.type === "image_url") {
    // 修復空 MIME type 的 data URL（例如 data:;base64,... → data:image/png;base64,...）
    const url = part.image_url?.url || '';
    if (url.startsWith('data:') && !url.startsWith('data:image/')) {
      const fixedUrl = url.replace(/^data:[^;]*;base64,/, 'data:image/png;base64,');
      return { ...part, image_url: { ...part.image_url, url: fixedUrl } };
    }
    return part;
  }

  if (part.type === "file_url") {
    return part;
  }

  throw new Error("Unsupported message content part");
};

const normalizeMessage = (message: Message) => {
  const { role, name, tool_call_id } = message;

  if (role === "tool" || role === "function") {
    const content = ensureArray(message.content)
      .map(part => (typeof part === "string" ? part : JSON.stringify(part)))
      .join("\n");

    return {
      role,
      name,
      tool_call_id,
      content,
    };
  }

  const contentParts = ensureArray(message.content).map(normalizeContentPart);

  // If there's only text content, collapse to a single string for compatibility
  if (contentParts.length === 1 && contentParts[0].type === "text") {
    return {
      role,
      name,
      content: contentParts[0].text,
    };
  }

  return {
    role,
    name,
    content: contentParts,
  };
};

const normalizeToolChoice = (
  toolChoice: ToolChoice | undefined,
  tools: Tool[] | undefined
): "none" | "auto" | ToolChoiceExplicit | undefined => {
  if (!toolChoice) return undefined;

  if (toolChoice === "none" || toolChoice === "auto") {
    return toolChoice;
  }

  if (toolChoice === "required") {
    if (!tools || tools.length === 0) {
      throw new Error(
        "tool_choice 'required' was provided but no tools were configured"
      );
    }

    if (tools.length > 1) {
      throw new Error(
        "tool_choice 'required' needs a single tool or specify the tool name explicitly"
      );
    }

    return {
      type: "function",
      function: { name: tools[0].function.name },
    };
  }

  if ("name" in toolChoice) {
    return {
      type: "function",
      function: { name: toolChoice.name },
    };
  }

  return toolChoice;
};

const resolveApiUrl = () =>
  ENV.forgeApiUrl && ENV.forgeApiUrl.trim().length > 0
    ? `${ENV.forgeApiUrl.replace(/\/$/, "")}/v1/chat/completions`
    : "https://forge.manus.im/v1/chat/completions";

const assertApiKey = () => {
  if (!ENV.forgeApiKey) {
    throw new Error("OPENAI_API_KEY is not configured");
  }
};

const normalizeResponseFormat = ({
  responseFormat,
  response_format,
  outputSchema,
  output_schema,
}: {
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
}):
  | { type: "json_schema"; json_schema: JsonSchema }
  | { type: "text" }
  | { type: "json_object" }
  | undefined => {
  const explicitFormat = responseFormat || response_format;
  if (explicitFormat) {
    if (
      explicitFormat.type === "json_schema" &&
      !explicitFormat.json_schema?.schema
    ) {
      throw new Error(
        "responseFormat json_schema requires a defined schema object"
      );
    }
    return explicitFormat;
  }

  const schema = outputSchema || output_schema;
  if (!schema) return undefined;

  if (!schema.name || !schema.schema) {
    throw new Error("outputSchema requires both name and schema");
  }

  return {
    type: "json_schema",
    json_schema: {
      name: schema.name,
      schema: schema.schema,
      ...(typeof schema.strict === "boolean" ? { strict: schema.strict } : {}),
    },
  };
};

/** 判斷是否為 rate limit 錯誤（412 / 429） */
const isRateLimitError = (status: number): boolean => status === 412 || status === 429;

/** 等待指定毫秒 */
const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

export async function invokeLLM(params: InvokeParams): Promise<InvokeResult> {
  assertApiKey();

  const {
    messages,
    tools,
    toolChoice,
    tool_choice,
    outputSchema,
    output_schema,
    responseFormat,
    response_format,
    thinkingBudget,
  } = params;

  const normalizedMsgs = messages.map(normalizeMessage);
  // Debug: log image URLs being sent to API
  for (const msg of normalizedMsgs) {
    if (Array.isArray((msg as any).content)) {
      for (const part of (msg as any).content) {
        if (part.type === 'image_url') {
          const url = part.image_url?.url || '';
          console.log('[LLM] image_url:', url.startsWith('data:') ? url.slice(0, 50) + '...' : url.slice(0, 100));
        }
      }
    }
  }
  const payload: Record<string, unknown> = {
    model: "gemini-2.5-flash",
    messages: normalizedMsgs,
  };

  if (tools && tools.length > 0) {
    payload.tools = tools;
  }

  const normalizedToolChoice = normalizeToolChoice(
    toolChoice || tool_choice,
    tools
  );
  if (normalizedToolChoice) {
    payload.tool_choice = normalizedToolChoice;
  }

  payload.max_tokens = 32768
  payload.thinking = {
    "budget_tokens": thinkingBudget ?? 128
  }

  const normalizedResponseFormat = normalizeResponseFormat({
    responseFormat,
    response_format,
    outputSchema,
    output_schema,
  });

  if (normalizedResponseFormat) {
    payload.response_format = normalizedResponseFormat;
  }

  const MAX_RETRIES = 3;
  const BASE_DELAY_MS = 3000; // 首次等待 3 秒

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const response = await fetch(resolveApiUrl(), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${ENV.forgeApiKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      const result = (await response.json()) as InvokeResult;
      // 防禦性檢查：API 偶爾回傳非標準格式（choices 不是 array 或為空）
      if (!result || !Array.isArray(result.choices) || result.choices.length === 0) {
        const raw = result as any;
        console.error('[LLM] Unexpected response format (choices missing/empty):', JSON.stringify(raw).slice(0, 500));
        // 嘗試從各種非標準欄位修復
        const fallbackContent =
          raw?.content ??
          raw?.text ??
          raw?.message?.content ??
          raw?.candidates?.[0]?.content?.parts?.[0]?.text ??
          null;
        if (fallbackContent) {
          return {
            id: raw?.id ?? `fallback-${Date.now()}`,
            created: raw?.created ?? Math.floor(Date.now() / 1000),
            model: raw?.model ?? 'unknown',
            choices: [{
              index: 0,
              message: { role: 'assistant' as Role, content: String(fallbackContent) },
              finish_reason: 'stop',
            }],
          };
        }
        // 無法修復時重試
        if (attempt < MAX_RETRIES) {
          console.warn(`[LLM] Empty/invalid choices, retrying... (attempt ${attempt + 1}/${MAX_RETRIES})`);
          await sleep(BASE_DELAY_MS);
          continue;
        }
        throw new Error(`LLM returned empty or invalid choices: ${JSON.stringify(raw).slice(0, 200)}`);
      }
      // 過濾掉 Gemini thinking 標籤，只保留實際回答內容
      for (const choice of result.choices) {
        if (typeof choice.message.content === 'string') {
          choice.message.content = choice.message.content
            .replace(/<thinking>[\s\S]*?<\/thinking>/g, '')
            .trim();
        }
      }
      return result;
    }

    const errorText = await response.text();

    // Rate limit：等待後重試
    if (isRateLimitError(response.status) && attempt < MAX_RETRIES) {
      const delay = BASE_DELAY_MS * Math.pow(2, attempt); // 3s, 6s, 12s
      console.warn(`[LLM] Rate limit hit (${response.status}), retrying in ${delay}ms... (attempt ${attempt + 1}/${MAX_RETRIES})`);
      await sleep(delay);
      continue;
    }

    throw new Error(
      `LLM invoke failed: ${response.status} ${response.statusText} – ${errorText}`
    );
  }

  throw new Error('LLM invoke failed: max retries exceeded');
}

/**
 * Stream LLM response using Server-Sent Events (SSE)
 * Returns an async generator that yields text chunks
 */
export async function* invokeLLMStream(params: InvokeParams): AsyncGenerator<string, void, unknown> {
  assertApiKey();

  const {
    messages,
    tools,
    toolChoice,
    tool_choice,
    outputSchema,
    output_schema,
    responseFormat,
    response_format,
  } = params;

  const payload: Record<string, unknown> = {
    model: "gemini-2.5-flash",
    messages: messages.map(normalizeMessage),
    stream: true, // Enable streaming
  };

  if (tools && tools.length > 0) {
    payload.tools = tools;
  }

  const normalizedToolChoice = normalizeToolChoice(
    toolChoice || tool_choice,
    tools
  );
  if (normalizedToolChoice) {
    payload.tool_choice = normalizedToolChoice;
  }

  payload.max_tokens = 32768;
  payload.thinking = {
    budget_tokens: 128,
  };

  const normalizedResponseFormat = normalizeResponseFormat({
    responseFormat,
    response_format,
    outputSchema,
    output_schema,
  });

  if (normalizedResponseFormat) {
    payload.response_format = normalizedResponseFormat;
  }

  const MAX_RETRIES = 3;
  const BASE_DELAY_MS = 3000;
  let response: Response | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    response = await fetch(resolveApiUrl(), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${ENV.forgeApiKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (response.ok) break;

    const errorText = await response.text();
    if (isRateLimitError(response.status) && attempt < MAX_RETRIES) {
      const delay = BASE_DELAY_MS * Math.pow(2, attempt);
      console.warn(`[LLM Stream] Rate limit hit (${response.status}), retrying in ${delay}ms... (attempt ${attempt + 1}/${MAX_RETRIES})`);
      await sleep(delay);
      response = null;
      continue;
    }
    throw new Error(`LLM stream invoke failed: ${response.status} ${response.statusText} – ${errorText}`);
  }

  if (!response || !response.ok) {
    throw new Error('LLM stream invoke failed: max retries exceeded');
  }

  if (!response.body) {
    throw new Error("Response body is null");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed === "data: [DONE]") continue;
        
        if (trimmed.startsWith("data: ")) {
          try {
            const jsonStr = trimmed.slice(6); // Remove "data: " prefix
            const data = JSON.parse(jsonStr);
            
            // Extract content delta from the stream
            const delta = data.choices?.[0]?.delta?.content;
            if (delta) {
              yield delta;
            }
          } catch (e) {
            // Skip invalid JSON lines
            console.error("Failed to parse SSE line:", trimmed, e);
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
