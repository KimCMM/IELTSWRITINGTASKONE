import { NextRequest, NextResponse } from "next/server";

interface AIFeedbackRequest {
  writing: string;
  level: string;
  processTitle: string;
  processTask: string;
  feedbackMode?: string;
  instruction?: string;
}

interface ErrorItem {
  type: string;
  original?: string;
  suggestion?: string;
  explanation?: string;
}

interface AIFeedbackResponse {
  estimatedBand?: string;
  summary?: string;
  errors: ErrorItem[];
  strengths?: string[];
  nextSteps?: string[];
}

const AI_FEEDBACK_TIMEOUT_MS = 20000;
const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const DEFAULT_OPENAI_MODEL = "gpt-4.1-mini";

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      const error = new Error("ChatGPT request timed out. Please try again.");
      error.name = "AbortError";
      reject(error);
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      (error) => {
        clearTimeout(timeout);
        reject(error);
      }
    );
  });
}

function buildPrompt(data: AIFeedbackRequest): string {
  const { writing, level, processTask, feedbackMode } = data;
  const levelMap: Record<string, string> = {
    band55: "5.5",
    band6: "6.0",
    band65: "6.5",
  };
  const targetBand = levelMap[level] || "6.0";

  if (feedbackMode === "error-types-only") {
    return `You are an IELTS Academic Writing Task 1 examiner. Your task is ONLY to identify and label language errors in a process paragraph.

## TASK DESCRIPTION
${processTask}

## CANDIDATE'S PARAGRAPH
${writing}

## INSTRUCTIONS
Analyze the paragraph for language errors only. Classify each error into ONE of these types:
- "grammar": subject-verb agreement, verb form, article errors, word order
- "lexis": wrong word choice, inappropriate register, collocation errors
- "spelling": spelling mistakes
- "cohesion": missing or wrong linkers, pronoun reference problems
- "task": missing key stages, missing passive voice, missing important details

## OUTPUT FORMAT
Return a JSON object with an "errors" array. Each error object must have:
- "type": the error classification (grammar/lexis/spelling/cohesion/task)
- "original": the exact error phrase from the text (or a brief description if the issue spans multiple words)

Do NOT provide corrections, suggestions, or explanations. Only label the errors.

## EXAMPLE
Input paragraph: "The strips is crushed and fibres are spinned."
Output: {"errors": [{"type": "grammar", "original": "is crushed"}, {"type": "spelling", "original": "spinned"}]}

## YOUR RESPONSE (JSON only, no markdown):`;
  }

  return `You are an IELTS Academic Writing Task 1 examiner. Evaluate the following process paragraph.

## TASK DESCRIPTION
${processTask}

## CANDIDATE'S PARAGRAPH
${writing}

## TARGET BAND
${targetBand}

## EVALUATION CRITERIA
1. Grammar accuracy (passive voice, subject-verb agreement, tense)
2. Lexical resource (word choice, collocation, register)
3. Spelling accuracy
4. Cohesion (linkers, pronoun reference, flow)
5. Task achievement (key stages covered, relevant details)

## OUTPUT FORMAT
Return a JSON object with this exact structure:
{
  "estimatedBand": "5.5" or "6.0" or "6.5",
  "summary": "Brief overall assessment (1-2 sentences)",
  "errors": [
    {"type": "error type", "original": "exact phrase", "suggestion": "correct form", "explanation": "why it's wrong"}
  ],
  "strengths": ["list of 2-3 things done well"],
  "nextSteps": ["2-3 specific improvement areas"]
}

## YOUR RESPONSE (JSON only, no markdown):`;
}

function extractJSON(text: string): Record<string, unknown> | null {
  const patterns = [
    /\{[\s\S]*"errors"[\s\S]*\}/,
    /```json\s*([\s\S]*?)\s*```/,
    /\{[\s\S]+\}/,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      try {
        const jsonStr = match[1] || match[0];
        return JSON.parse(jsonStr);
      } catch {
        continue;
      }
    }
  }
  return null;
}

function getOpenAIOutputText(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";

  const response = payload as {
    output_text?: unknown;
    output?: Array<{
      content?: Array<{
        text?: unknown;
        type?: string;
      }>;
    }>;
  };

  if (typeof response.output_text === "string") {
    return response.output_text;
  }

  if (Array.isArray(response.output)) {
    return response.output
      .flatMap((item) => item.content || [])
      .map((content) => (typeof content.text === "string" ? content.text : ""))
      .filter(Boolean)
      .join("\n");
  }

  return "";
}

async function getChatGPTFeedback(prompt: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AI_FEEDBACK_TIMEOUT_MS);

  try {
    const response = await fetch(OPENAI_RESPONSES_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || DEFAULT_OPENAI_MODEL,
        instructions:
          "You are a careful IELTS Academic Writing Task 1 examiner. Return valid JSON only. Do not include markdown.",
        input: prompt,
        temperature: 0.2,
        max_output_tokens: 900,
      }),
      signal: controller.signal,
    });

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMessage =
        typeof payload === "object" &&
        payload !== null &&
        "error" in payload &&
        typeof (payload as { error?: { message?: unknown } }).error?.message === "string"
          ? (payload as { error: { message: string } }).error.message
          : "ChatGPT service error. Please try again later.";

      throw new Error(errorMessage);
    }

    return getOpenAIOutputText(payload);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as AIFeedbackRequest;
    const { writing, feedbackMode } = body;

    if (!writing || typeof writing !== "string" || writing.trim().length === 0) {
      return NextResponse.json(
        { error: "Writing content is required" },
        { status: 400 }
      );
    }

    try {
      const content = await withTimeout(
        getChatGPTFeedback(buildPrompt(body)),
        AI_FEEDBACK_TIMEOUT_MS + 1000
      );

      if (!content) {
        return NextResponse.json(
          { error: "Empty response from ChatGPT." },
          { status: 502 }
        );
      }

      const parsed = extractJSON(content);
      if (!parsed) {
        if (feedbackMode === "error-types-only") {
          return NextResponse.json({ errors: [] });
        }
        return NextResponse.json({
          estimatedBand: "6.0",
          summary: "Unable to parse AI response. Please try again.",
          errors: [],
          strengths: [],
          nextSteps: [],
        });
      }

      const result: AIFeedbackResponse = {
        estimatedBand: parsed.estimatedBand as string | undefined,
        summary: parsed.summary as string | undefined,
        errors: (parsed.errors as ErrorItem[]) || [],
        strengths: parsed.strengths as string[] | undefined,
        nextSteps: parsed.nextSteps as string[] | undefined,
      };

      return NextResponse.json(result);
    } catch (fetchError) {
      console.error("ChatGPT invocation error:", fetchError);
      if (fetchError instanceof Error && fetchError.name === "AbortError") {
        return NextResponse.json(
          { error: "ChatGPT request timed out. Please try again." },
          { status: 504 }
        );
      }
      return NextResponse.json(
        {
          error:
            fetchError instanceof Error
              ? fetchError.message
              : "ChatGPT service error. Please try again later.",
        },
        { status: 502 }
      );
    }
  } catch (error) {
    console.error("AI feedback route error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
