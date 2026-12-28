/** Turns text into numbers, so that texts with a similar meaning are close together. */

import path from "node:path";

export const SIZE = 384;

export type Embedder = {
  name: string;
  /** Questions and passages are prepared differently by some models. */
  embed(texts: string[], as: "question" | "passage"): Promise<number[][]>;
};

export type Reranker = {
  name: string;
  /** Reads the question and one passage together. Higher means a better match. */
  score(question: string, passages: string[]): Promise<number[]>;
};

export type SearchModels = { embedder: Embedder; reranker: Reranker | null; notice: string | null };

const EMBEDDING_MODEL = "Xenova/bge-small-en-v1.5";
const RERANKING_MODEL = "Xenova/ms-marco-MiniLM-L-6-v2";

function normalise(vector: number[]): number[] {
  const length = Math.hypot(...vector) || 1;
  return vector.map((v) => v / length);
}

/**
 * Compares spelling only: each word, and each group of 3 letters, adds to one of 384 numbers.
 * It knows nothing about meaning. The tests use it, and the app can fall back to it.
 */
export const spellingEmbedder: Embedder = {
  name: "spelling",
  async embed(texts) {
    return texts.map((text) => {
      const vector = new Array<number>(SIZE).fill(0);
      const add = (token: string, weight: number) => {
        let hash = 2166136261;
        for (const char of token) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
        vector[hash % SIZE]! += hash & 1024 ? weight : -weight;
      };
      for (const word of text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []) {
        add(word, 1);
        for (let i = 0; i + 3 <= word.length; i++) add(`#${word.slice(i, i + 3)}`, 0.35);
      }
      return normalise(vector);
    });
  },
};

/** Two small open models that run on this computer. They are free and no text leaves it. */
async function loadLocal(): Promise<SearchModels> {
  const { AutoModelForSequenceClassification, AutoTokenizer, env, pipeline } = await import(
    "@huggingface/transformers"
  );
  env.cacheDir = path.join(process.cwd(), ".data/models");
  if (process.env.MODEL_FOLDER) env.localModelPath = path.resolve(process.env.MODEL_FOLDER);
  const extract = await pipeline("feature-extraction", EMBEDDING_MODEL, { dtype: "q8" });
  const tokenizer = await AutoTokenizer.from_pretrained(RERANKING_MODEL);
  const model = await AutoModelForSequenceClassification.from_pretrained(RERANKING_MODEL, { dtype: "q8" });
  return {
    notice: null,
    embedder: {
      name: "bge-small-en-v1.5",
      async embed(texts, as) {
        // This model was trained with this sentence in front of each question.
        const prefix = as === "question" ? "Represent this sentence for searching relevant passages: " : "";
        const vectors: number[][] = [];
        for (let i = 0; i < texts.length; i += 16) {
          const batch = texts.slice(i, i + 16).map((t) => prefix + t);
          vectors.push(...(await extract(batch, { pooling: "cls", normalize: true })).tolist());
        }
        return vectors;
      },
    },
    reranker: {
      name: "ms-marco-MiniLM-L-6-v2",
      async score(question, passages) {
        if (!passages.length) return [];
        const inputs = tokenizer(new Array(passages.length).fill(question), {
          text_pair: passages,
          padding: true,
          truncation: true,
        });
        const { logits } = await model(inputs);
        return (logits.tolist() as number[][]).map((row) => row[0]!);
      },
    },
  };
}

async function loadOpenAI(): Promise<SearchModels> {
  const [{ createOpenAI }, { embedMany }] = await Promise.all([import("@ai-sdk/openai"), import("ai")]);
  const model = createOpenAI().embedding("text-embedding-3-small");
  return {
    notice: null,
    reranker: null,
    embedder: {
      name: "text-embedding-3-small",
      async embed(texts) {
        const { embeddings } = await embedMany({
          model,
          values: texts,
          providerOptions: { openai: { dimensions: SIZE } },
        });
        return embeddings;
      },
    },
  };
}

export async function loadSearchModels(choice = process.env.SEARCH_MODEL || "local"): Promise<SearchModels> {
  const basic = { embedder: spellingEmbedder, reranker: null };
  if (choice === "spelling") return { ...basic, notice: "Search compares spelling only, not meaning." };
  if (choice === "openai") return loadOpenAI();
  try {
    return await loadLocal();
  } catch (error) {
    console.error("The search model did not load", error);
    return {
      ...basic,
      notice: "The search model could not be downloaded, so search compares spelling only. Restart to try again.",
    };
  }
}
