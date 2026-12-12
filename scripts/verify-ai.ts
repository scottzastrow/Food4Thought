/** Opt-in provider check. Two paid calls at most, no scan submission or database writes. */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadEnvConfig } from "@next/env";
import { LocalPhotoStorage } from "../lib/services/ingestion/local-photo-storage";
import { OpenAiFoodVisionProvider } from "../lib/services/vision/openai-adapter";
import { OpenAiUsdaMatchSelector } from "../lib/services/nutrition/ai-match-selector";
import { FOOD_MODEL, foodModelOptions } from "../lib/services/openai-model";

async function verify() {
  loadEnvConfig(process.cwd(), false);
  for (const key of ["VISION_PROVIDER", "USDA_MATCH_SELECTOR"]) {
    if (process.env[key] !== "openai") throw new Error(`${key} is not set to openai. No calls made.`);
  }
  if (!process.env.OPENAI_API_KEY) throw new Error("Missing OPENAI_API_KEY. No calls made.");
  for (const key of ["OPENAI_VISION_MODEL", "OPENAI_MATCH_MODEL"]) {
    if (foodModelOptions(process.env[key]).model !== FOOD_MODEL) {
      throw new Error(`${key} overrides ${FOOD_MODEL}. No calls made.`);
    }
  }

  const dir = await mkdtemp(join(tmpdir(), "food4thought-check-"));
  try {
    // Keep the fixture completely separate from uploaded photos.
    process.env.PHOTO_STORAGE_DIR = dir;
    const bytes = await readFile("scripts/fixtures/banana.jpg");
    const photoId = await new LocalPhotoStorage().save(new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }));
    const vision = await new OpenAiFoodVisionProvider().analyze(photoId);
    const fruit = vision.foodCandidates.find(item => /\bbananas?\b/i.test(item.name));
    if (vision.contentClassification !== "food" || vision.isLowQuality || !fruit) {
      throw new Error("Photo analysis did not identify the banana.");
    }
    console.log(`PASS photo analysis (${FOOD_MODEL}) identified a banana`);

    // Fixed USDA SR Legacy candidates make the test independent of search ranking and API quotas.
    const result = await new OpenAiUsdaMatchSelector().selectMatches([{
      ingredientName: fruit.name,
      verified: null,
      candidates: [
        { fdcId: 171688, description: "Apples, raw, with skin", dataType: "SR Legacy", score: 1 },
        { fdcId: 173944, description: "Bananas, raw", dataType: "SR Legacy", score: 1 },
      ],
    }], vision.mealContext);
    if (result.status !== "completed" || result.selections[0]?.fdcId !== 173944) {
      throw new Error(`USDA matching did not select raw banana (status ${result.status}).`);
    }
    console.log(`PASS USDA matching (${FOOD_MODEL}) selected Bananas, raw (173944)`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

verify().catch((error: unknown) => {
  console.error("FAIL", error instanceof Error ? error.message : "AI provider check failed");
  process.exitCode = 1;
});
