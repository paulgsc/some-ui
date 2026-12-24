#
# Rust toolchain + core Rust build dependencies.
# Consumed by every shell that touches Rust or wasm.
#
# Note: cargo-deny and cargo-audit live in nix/deny — kept out of here
# so the ci shell closure stays small on pure Rust build jobs.
{pkgs, ...}: let
  stable = pkgs.rust-bin.stable.latest;
  targets = [
    "x86_64-unknown-linux-gnu"
    "wasm32-unknown-unknown"
  ];

  rustToolchain = stable.default.override {
    inherit targets;
    extensions = [
      "rust-src"
      "rust-analyzer"
      "clippy"
    ];
  };

  # The same release with only what CI runs. cache.nixos.org has no copy of
  # either toolchain, so every CI job assembles it from Rust's own tarballs,
  # and the editor's parts (rust-docs, rust-src, rust-analyzer) were over a
  # third of that time (#4396).
  ciToolchain = stable.minimal.override {
    inherit targets;
    extensions = [
      "clippy"
      "rustfmt"
    ];
  };

  buildDeps = with pkgs; [
    wasm-pack
    pkg-config
    openssl
    openssl.dev
  ];
in {
  # Packages needed at compile time in every shell that touches Rust
  deps = [rustToolchain] ++ buildDeps;

  # The CI shells' (ci, deny).
  ciDeps = [ciToolchain] ++ buildDeps;

  # Extra ergonomics — local dev only, not in CI
  devDeps = with pkgs; [
    rust-analyzer
    cargo-edit
    cargo-watch
    cargo-expand
    cargo-flamegraph
    sqlx-cli
  ];

  env = {
    RUST_BACKTRACE = "1";
    RUST_LOG = "debug";
  };

  ciEnv = {
    RUST_BACKTRACE = "1";
    RUST_LOG = "info";
  };
}