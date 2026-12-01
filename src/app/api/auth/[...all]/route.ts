import { toNextJsHandler } from "better-auth/next-js";
import { guardAuth } from "@/features/auth/guard";
import { getAuth } from "@/server/auth";

export function GET(request: Request) {
  return guardAuth(request, toNextJsHandler(getAuth()).GET);
}

export function POST(request: Request) {
  return guardAuth(request, toNextJsHandler(getAuth()).POST);
}
