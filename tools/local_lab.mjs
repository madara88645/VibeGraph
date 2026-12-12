// Optional, local CPU runner. No automatic model downloads or package installation.
import { json } from 'node:stream/consumers';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [modelPath, prefix] = process.argv.slice(2);
// Python can send more than a single pipe buffer, especially for five repeats.
const plan = await json(process.stdin);
const { threads, contextSize, maxTokens, temperature, topP } = plan.settings;
const load = createRequire(resolve(prefix, 'package.json'));
const { getLlama, LlamaChatSession } = await import(pathToFileURL(load.resolve('node-llama-cpp')));
const llama = await getLlama({ gpu: false, build: 'never', progressLogs: false });
const model = await llama.loadModel({ modelPath: resolve(modelPath) });
const results = [];
try {
  const grammars = new Map();
  for (const [id, schema] of Object.entries(plan.schemas || {})) {
    grammars.set(id, await llama.createGrammarForJsonSchema(schema));
  }
  // One unscored warmup. No sequence, prompt cache, or messages carry between trials.
  const work = [{ messages: [{ content: 'Answer briefly.' }, { content: 'Say hello.' }] }, ...plan.trials];
  for (const [index, { messages, ...trial }] of work.entries()) {
    const context = await model.createContext({ contextSize, threads });
    try {
      const sequence = context.getSequence();
      const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: messages[0].content });
      const start = performance.now();
      // Sampling seed is matched within a block. Only the instruction package changes.
      const text = await session.prompt(messages[1].content, {
        maxTokens,
        temperature,
        grammar: grammars.get(trial.caseId),
        seed: plan.seed + (trial.round || 0),
        topP,
      });
      const elapsedMs = Math.round(performance.now() - start);
      const { usedInputTokens, usedOutputTokens } = sequence.tokenMeter.getState();
      session.dispose();
      if (index === 0) continue;
      results.push({
        ...trial,
        text,
        elapsedMs,
        inputTokens: usedInputTokens,
        outputTokens: usedOutputTokens,
      });
      process.stderr.write(`${index}/${plan.trials.length} ${trial.caseId} ${trial.mode} ${elapsedMs} ms\n`);
    } finally {
      await context.dispose();
    }
  }
  process.stdout.write(JSON.stringify(results));
} finally {
  await model.dispose();
  await llama.dispose();
}
