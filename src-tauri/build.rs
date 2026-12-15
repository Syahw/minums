use std::env;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        build_reconstruct_helper();
    }
    tauri_build::build()
}

/// Compile the Object Capture sidecar (`helpers/reconstruct/main.swift`) to
/// `binaries/minums-reconstruct-<target triple>`, where Tauri's `externalBin`
/// (see `tauri.macos.conf.json`) expects it. It's built for macOS 11 so the
/// binary always launches; it checks for macOS 13+ and Object Capture support
/// at runtime and reports "unsupported" otherwise.
fn build_reconstruct_helper() {
    let dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let src = dir.join("helpers/reconstruct/main.swift");
    println!("cargo:rerun-if-changed={}", src.display());
    let target = env::var("TARGET").unwrap();
    let swift_target =
        if target.starts_with("aarch64") { "arm64-apple-macos11.0" } else { "x86_64-apple-macos11.0" };
    let out_dir = dir.join("binaries");
    let out = out_dir.join(format!("minums-reconstruct-{target}"));

    let fresh = match (out.metadata().and_then(|m| m.modified()), src.metadata().and_then(|m| m.modified())) {
        (Ok(bin), Ok(source)) => bin >= source,
        _ => false,
    };
    if !fresh {
        compile(&src, swift_target, &out_dir, &out);
    }
    // `tauri build --target universal-apple-darwin` builds each architecture,
    // then bundles `minums-reconstruct-universal-apple-darwin`: make it once
    // both halves exist.
    let arm = out_dir.join("minums-reconstruct-aarch64-apple-darwin");
    let intel = out_dir.join("minums-reconstruct-x86_64-apple-darwin");
    if arm.exists() && intel.exists() {
        let universal = out_dir.join("minums-reconstruct-universal-apple-darwin");
        let _ =
            Command::new("lipo").arg("-create").arg(&arm).arg(&intel).arg("-output").arg(&universal).status();
    }
}

fn compile(src: &std::path::Path, swift_target: &str, out_dir: &std::path::Path, out: &std::path::Path) {
    std::fs::create_dir_all(out_dir).expect("create binaries/");
    let status = Command::new("xcrun")
        .args(["swiftc", "-O", "-swift-version", "5", "-target", swift_target])
        .arg(src)
        .arg("-o")
        .arg(out)
        .status();
    match status {
        Ok(s) if s.success() => {}
        Ok(s) => panic!(
            "compiling the Object Capture helper failed ({s}). Is Xcode or the Command Line Tools installed?"
        ),
        Err(e) => panic!(
            "couldn't run swiftc for the Object Capture helper: {e}. Install the Xcode Command Line Tools."
        ),
    }
}
