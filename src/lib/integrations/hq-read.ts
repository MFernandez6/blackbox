import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/security/safe-compare";

export function hqJson(body: object, status = 200, headers?: HeadersInit) {
  const response = NextResponse.json(body, { status, headers });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function hqRead(request: Request, read: () => Promise<Response>) {
  const secret = process.env.HQ_INTEGRATION_TOKEN;
  const token = /^Bearer +([A-Za-z0-9._~+/-]+=*)$/i.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
  if (!secret || !token || !safeEqual(secret, token)) {
    return hqJson({ error: "Unauthorized" }, 401, { "WWW-Authenticate": "Bearer" });
  }

  try {
    return await read();
  } catch {
    return hqJson({ error: "Source unavailable" }, 500);
  }
}
