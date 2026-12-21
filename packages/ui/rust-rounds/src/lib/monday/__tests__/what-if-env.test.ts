import { whatIfEnv } from "@rust-rounds/lib/monday/what-if-env"
import { describe, expect, it } from "vitest"

describe("whatIfEnv (RR38)", () => {
  it("keeps what a build needs by exact name, and nothing else", () => {
    const env = whatIfEnv({
      PATH: "/usr/bin",
      HOME: "/root",
      SSL_CERT_FILE: "/ca.crt",
      CARGO_HTTP_CAINFO: "/ca.crt",
      HTTPS_PROXY: "http://proxy:3128",
      JOBS_MAILBOX_TOKEN: "t",
      GH_TOKEN: "t",
      FOO_KEY_B64: "k",
      SSL_PRIVATE: "k",
      CARGO_REGISTRIES_X_TOKEN: "t",
    })
    expect(env).toEqual({
      GIT_CONFIG_COUNT: "0",
      PATH: "/usr/bin",
      HOME: "/root",
      SSL_CERT_FILE: "/ca.crt",
      CARGO_HTTP_CAINFO: "/ca.crt",
      HTTPS_PROXY: "http://proxy:3128",
      CI: "1",
      RUST_BACKTRACE: "0",
    })
  })

  it("leaves out a URL with a user in it, a proxy's or a rewrite's", () => {
    const env = whatIfEnv({
      HTTPS_PROXY: "http://me:secret@proxy:3128",
      GIT_CONFIG_COUNT: "4",
      GIT_CONFIG_KEY_0: "url.https://github.com/.insteadOf",
      GIT_CONFIG_VALUE_0: "git@github.com:",
      GIT_CONFIG_KEY_1: "url.https://me:secret@github.com/.insteadOf",
      GIT_CONFIG_VALUE_1: "https://github.com/",
      GIT_CONFIG_KEY_2: "http.extraHeader",
      GIT_CONFIG_VALUE_2: "Authorization: Bearer t",
      GIT_CONFIG_KEY_3: "credential.helper",
      GIT_CONFIG_VALUE_3: "store",
    })
    expect(env).toEqual({
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "url.https://github.com/.insteadOf",
      GIT_CONFIG_VALUE_0: "git@github.com:",
      CI: "1",
      RUST_BACKTRACE: "0",
    })
  })
})
