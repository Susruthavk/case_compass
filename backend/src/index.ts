import { createApp } from "./app.js";
import { seedIfEmpty } from "./seed.js";

// Fill empty tables from data/seed before taking requests.
try {
  await seedIfEmpty();
} catch (err) {
  console.error("Seeding failed:", err);
  process.exit(1);
}

const port = Number(process.env.PORT ?? 3001);
createApp().listen(port, () => {
  console.log(`CaseCompass API listening on port ${port}`);
});
