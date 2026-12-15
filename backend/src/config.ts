import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT ?? 8787),
  databaseUrl: process.env.DATABASE_URL?.trim() ?? '',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? '',
  openaiApiKey: process.env.OPENAI_API_KEY?.trim() ?? '',
};

export function hasDatabase(): boolean {
  return Boolean(config.databaseUrl);
}

export function getActiveAiProvider(): 'gemini' | 'openai' | null {
  if (config.geminiApiKey) return 'gemini';
  if (config.openaiApiKey) return 'openai';
  return null;
}
