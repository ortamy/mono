import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOKEN = "z7q4m1x";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("t") !== TOKEN) {
    return new NextResponse("not found", { status: 404 });
  }

  const key = process.env.OPENROUTER_API_KEY || "";
  const probe = async (maxTokens: number) => {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "deepseek/deepseek-chat",
        messages: [{ role: "user", content: "hi" }],
        max_tokens: maxTokens,
      }),
    });
    const body = await response.text();
    const afford = /afford (\d+)/i.exec(body)?.[1] ?? null;
    return { status: response.status, afford };
  };

  return NextResponse.json({
    keyTail: key.slice(-4),
    tiny: await probe(10),
    small: await probe(40),
    medium: await probe(80),
  });
}