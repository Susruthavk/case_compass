import { createApp } from "./app.js";
import { seedIfEmpty } from "./seed.js";
import { routeAllNew } from "./service.js";

// Fill empty tables from data/seed before taking requests.
try {
  await seedIfEmpty();
} catch (err) {
  console.error("Seeding failed:", err);
  process.exit(1);
}

// Route the seeded cases that are still new, so the screens have decisions to show right away.
try {
  const { routed, failed } = await routeAllNew();
  if (routed + failed > 0) console.log(`routed ${routed} waiting cases${failed ? `, ${failed} failed` : ""}`);
} catch (err) {
  console.error("Routing the seeded cases failed:", err);
}

const port = Number(process.env.PORT ?? 3001);
createApp().listen(port, () => {
  console.log(`CaseCompass API listening on port ${port}`);
});
