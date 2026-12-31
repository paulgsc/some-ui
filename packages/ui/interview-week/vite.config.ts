import { resolve } from "path"
import { createViteConfig } from "@some-ui/vite-config"

export default createViteConfig({
  packageName: "@some-ui/interview-week",
  libraryName: "SomeUIInterviewWeek",
  entries: { reading: "src/reading.ts" },
  alias: {
    "@interview-week": resolve(import.meta.dirname, "src"),
  },
})
