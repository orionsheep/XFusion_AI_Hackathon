import { checkLlmHealth, getLlmConfig, getVoiceConfig } from "./llm_client";

async function main(): Promise<number> {
  const llm = getLlmConfig();
  const voice = getVoiceConfig();
  const result = await checkLlmHealth(llm);
  console.log(
    JSON.stringify(
      {
        ok: result.ok,
        llm: {
          provider: llm.provider,
          base_url_present: Boolean(llm.baseUrl),
          api_key_present: Boolean(llm.apiKey),
          model: llm.model || null,
          configured: llm.configured,
          missing: llm.missing,
          health_error: result.ok ? null : result.error,
          health_duration_ms: result.duration_ms,
        },
        voice: {
          provider: voice.provider,
          base_url_present: Boolean(voice.baseUrl),
          api_key_present: Boolean(voice.apiKey),
          model: voice.model || null,
          language: voice.language || null,
          reuse_llm: voice.reuseLlm,
          configured: voice.configured,
          missing: voice.missing,
        },
      },
      null,
      2,
    ),
  );
  return result.ok ? 0 : 1;
}

if (require.main === module) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.log(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
      process.exitCode = 1;
    });
}
