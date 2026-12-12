# Connect a model

[Home](../README.md) · [Türkçe](../README.tr.md) · [Provider registry](../app/ai_models.py)

VibeGraph works without a key. Use the bundled Daily Planner for prepared explanations and chat. Use **Prepare agent context** or the CLI for a local Markdown brief. To send a live question about your own project, connect a model to a trusted VibeGraph API and upload the relevant code.

![Provider, model, key and connection check in AI Settings](screenshots/07-ai.png)

1. Open **AI Settings**. Check the destination host, choose a provider and select a model your account can use.
2. Enter the provider's API key. The local Ollama option needs no personal key.
3. Check the connection. VibeGraph requests the model catalog without including your project or requesting generated text. A restricted key may be able to generate text without listing models. A successful list request does not verify generation, credits or quota.
4. Save. Select a symbol in an uploaded project and request an explanation or open chat. Generation can incur provider charges. Check the answer against the source.
5. Use **Clear Key** to remove the key for the selected provider. Repeat for any other providers used in that tab.

## Supported connections

Model IDs below are examples from the [catalog](../app/ai_models.py). Account entitlements, aliases and provider availability can change. The API publishes its active choices through `GET /api/ai-config`.

| Selection | Example model | Protocol | Provider reference |
| --- | --- | --- | --- |
| OpenRouter | `deepseek/deepseek-v4-flash` | Chat Completions | [Catalog](https://openrouter.ai/models) |
| OpenAI | `gpt-5.4-mini` | Responses | [Model documentation](https://developers.openai.com/api/docs/models/gpt-5.4-mini) |
| Anthropic | `claude-sonnet-4-6` | OpenAI-compatible chat | [Compatibility](https://platform.claude.com/docs/en/api/openai-sdk) |
| Google Gemini | `gemini-3.1-flash-lite` | OpenAI-compatible chat | [Compatibility](https://ai.google.dev/gemini-api/docs/openai) |
| DeepSeek | `deepseek-v4-pro` | Chat Completions | [API guide](https://api-docs.deepseek.com/) |
| Groq | `llama-3.3-70b-versatile` | OpenAI-compatible chat | [Compatibility](https://console.groq.com/docs/openai) |
| Mistral | `mistral-small-latest` | Chat Completions | [Models](https://docs.mistral.ai/models) |
| Together AI | `Qwen/Qwen3.6-Plus` | OpenAI-compatible chat | [Compatibility](https://docs.together.ai/docs/openai-api-compatibility) |
| xAI | `grok-4.7` | Responses | [Quick start](https://docs.x.ai/developers/quickstart) |
| Ollama | An installed model ID | Local OpenAI-compatible chat | [Compatibility](https://docs.ollama.com/api/openai-compatibility) |

OpenAI API billing and ChatGPT subscriptions are separate. This app accepts provider API keys. Never enter a ChatGPT password, browser cookie or session token.

## Agent Lab

[Agent Lab](agent-lab.md) needs no key to read results, inspect inputs or try an external agent. **Run a model** uses the selected connection for independent one-reply exercises. Cloud providers require a personal key even if the server offers an OpenRouter fallback. Ollama must be enabled by the operator. A public instance with Ollama enabled can use operator compute. Set an appropriate access policy and `VIBEGRAPH_RATE_LIMIT_LAB`, which defaults to `45/minute`.

The browser sends one exercise ID, condition, revision and model per request. The API constructs the messages from its own examples. Starting a run sends 3–45 requests. **Stop after this request** allows the current request to finish. There are no automatic generation retries. A timed-out request can still cost money. The [transport](../teacher/transport.py) determines response options and output limits by provider. The forecast uses those limits. Enter current USD rates yourself and verify actual billing with the provider.

Live results store normalized choices, counts and elapsed time. The JUnit reader discards test names, output and failure messages. The separate voluntary **private study file** includes your goal, rules, skill and brief in plain text. Review agent and revision labels before sharing a result.

## Privacy and lifecycle

- The public browser demo uses prepared answers. Snapshot-only projects contain no target source. They support local mapping, comparisons and agent briefs. Live chat and source inspection require an upload.
- Tab `sessionStorage` holds the selected provider and keys separately per provider. Model choices persist in `localStorage`. Anyone with access to the running page or its scripts could access tab data. Use HTTPS on a trusted installation.
- The browser sends `Authorization: Bearer …` to the VibeGraph API when a key is needed. `X-VibeGraph-Provider` selects a known server-side destination. The server checks the model against the provider catalog. Browser input cannot supply an arbitrary endpoint. Avoid logging these headers in reverse proxies.
- An explanation or question can include a snippet, comments, identifiers, file names, neighboring calls and conversation history. Optional learning refinement and step narration also send relevant context. Review the provider's terms for handling these inputs. Prefer an offline report when no source can be shared.
- Chat streams through the VibeGraph server. OpenAI and xAI use Responses with `store=false`. Other providers use Chat Completions. The adapter omits options some providers reject. A storage flag does not guarantee a provider's retention policy.
- Uploads expire after an hour by default. The service sweeps expired folders periodically. If an upload has expired, re-upload before requesting a new explanation. Existing structural results can remain visible in the tab.

## Server operators

Copy [`.env.example`](../.env.example) to `.env` in your local installation if you need overrides. Restart the API after a change.

**Customize a catalog.** Set `VIBEGRAPH_OPENAI_MODELS`, `VIBEGRAPH_ANTHROPIC_MODELS`, `VIBEGRAPH_GEMINI_MODELS`, `VIBEGRAPH_DEEPSEEK_MODELS`, `VIBEGRAPH_GROQ_MODELS`, `VIBEGRAPH_MISTRAL_MODELS`, `VIBEGRAPH_TOGETHER_MODELS` or `VIBEGRAPH_XAI_MODELS` to a comma-separated list of supported IDs. A valid list replaces that provider's defaults. `OPENROUTER_ALLOWED_MODELS` adds IDs to its curated list. `OPENROUTER_DEFAULT_MODEL` sets its first choice.

**Use a locally installed model.** Start Ollama on the same host as the VibeGraph API. Check the exact installed model IDs with `ollama list`. For example, if `qwen3:8b` is installed, launch the web server as follows after building the UI.

```sh
VIBEGRAPH_OLLAMA_MODELS=qwen3:8b python serve.py
```

The API connects to `http://127.0.0.1:11434/v1`. In a container, loopback points inside that container. A remote VibeGraph installation would use its own Ollama process. Enable this option only when users are authorized to access that process.

**Shared OpenRouter credentials.** `OPENROUTER_API_KEY` is a server fallback only with `ALLOW_SERVER_FALLBACK_KEY=true`. This grants access to server-funded generation to users who can reach the API. Keep it disabled on public installations unless access and spending are controlled. No other provider receives this fallback.

## Troubleshooting

| Observation | Check |
| --- | --- |
| Settings cannot load | Start the API. Confirm `/api/health` and `/api/ai-config` are reachable through the same origin. |
| Model missing from the list | Confirm the ID in the provider catalog, the server override and the account's permissions. |
| Key rejected | Check the provider and destination. Clear the stale entry and enter a valid key for that provider. |
| Quota or rate limit | Check both provider limits and VibeGraph's API limits. Do not retry a paid request blindly. |
| Expired source | Upload the project again. A snapshot cannot reconstruct source text. |
| Connection succeeds but chat fails | A catalog check cannot exercise a model or validate its streaming and output options. Inspect the sanitized status and the provider's current documentation. |

[Protocol tests](../tests/test_provider_protocols.py) run real SDK request construction with mocked HTTP responses. They cover payloads and answer extraction without a paid generation. Use a small, non-sensitive example for any account-specific acceptance test.
