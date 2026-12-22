import { resolve } from "path"
import { createViteConfig } from "@some-ui/vite-config"

export default createViteConfig({
  packageName: "@some-ui/job-desk",
  libraryName: "SomeJobDesk",
  entries: { routine: "src/routine.ts", sample: "src/sample.ts" },
  alias: {
    "@job-desk": resolve(import.meta.dirname, "src"),
  },
})
