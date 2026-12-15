// minums-reconstruct: Minums' Apple Object Capture sidecar (macOS).
//
// Runs as a separate process so a crash or an out-of-memory kill during
// photogrammetry can't take the app down. It talks to Minums through one JSON
// object per line on stdout:
//
//   minums-reconstruct --probe
//     {"event":"probe","supported":true,"os":"26.6.2","arch":"arm64","memoryBytes":…,"freeBytes":…}
//
//   minums-reconstruct --input <photos dir> --output <dir> [--detail reduced|medium|preview]
//                      [--ordering sequential|unordered] [--sensitivity normal|high]
//     {"event":"stage","stage":"processing"}
//     {"event":"progress","fraction":0.42,"remaining":95.0}
//     {"event":"skipped","file":"0007.jpg","reason":"…"}
//     {"event":"done","glb":"<dir>/model.glb","triangles":…,"vertices":…,"textureSize":2048,"bytes":…,"seconds":…}
//     {"event":"error","code":"insufficient_features","message":"…"}
//
// Object Capture writes OBJ + MTL + PNG textures when given a folder; this
// tool converts that to a single binary glTF (GLB) with a JPEG base-colour
// texture of at most 2048 px, which is what the Minums viewer loads.

import CoreGraphics
import Foundation
import ImageIO
import RealityKit
import UniformTypeIdentifiers

// MARK: - output

func emit(_ obj: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys]),
          let line = String(data: data, encoding: .utf8) else { return }
    print(line)
    fflush(stdout)
}

func fail(_ code: String, _ message: String) -> Never {
    emit(["event": "error", "code": code, "message": message])
    exit(1)
}

// MARK: - system info

func osVersion() -> String {
    let v = ProcessInfo.processInfo.operatingSystemVersion
    return "\(v.majorVersion).\(v.minorVersion).\(v.patchVersion)"
}

func freeMemoryBytes() -> UInt64 {
    var stats = vm_statistics64()
    var count = mach_msg_type_number_t(MemoryLayout<vm_statistics64_data_t>.size / MemoryLayout<integer_t>.size)
    let kr = withUnsafeMutablePointer(to: &stats) {
        $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
            host_statistics64(mach_host_self(), HOST_VM_INFO64, $0, &count)
        }
    }
    guard kr == KERN_SUCCESS else { return 0 }
    // Free and inactive (reclaimable) pages.
    return (UInt64(stats.free_count) + UInt64(stats.inactive_count)) * UInt64(vm_kernel_page_size)
}

func arch() -> String {
    #if arch(arm64)
        return "arm64"
    #else
        return "x86_64"
    #endif
}

func probe() -> Never {
    var out: [String: Any] = [
        "event": "probe",
        "os": osVersion(),
        "arch": arch(),
        "memoryBytes": ProcessInfo.processInfo.physicalMemory,
        "freeBytes": freeMemoryBytes(),
    ]
    // `isSupported` exists from macOS 13; on 12 support can't be checked, so we don't assume it.
    if #available(macOS 13.0, *) {
        out["supported"] = PhotogrammetrySession.isSupported
        if !PhotogrammetrySession.isSupported {
            out["reason"] = "This Mac's graphics hardware doesn't support Object Capture."
        }
    } else {
        out["supported"] = false
        out["reason"] = "Minums needs macOS 13 or later for Object Capture."
    }
    emit(out)
    exit(0)
}

// MARK: - arguments

var args = [String: String]()
var flags = Set<String>()
do {
    var it = CommandLine.arguments.dropFirst().makeIterator()
    while let a = it.next() {
        if a == "--probe" { flags.insert(a) } else if a.hasPrefix("--"), let v = it.next() { args[a] = v } else {
            fail("usage", "Unexpected argument \(a)")
        }
    }
}
if flags.contains("--probe") { probe() }
// Development aid: convert an existing Object Capture OBJ folder without reconstructing.
if let raw = args["--convert"], let out = args["--output"] {
    convert(raw: URL(fileURLWithPath: raw, isDirectory: true), output: URL(fileURLWithPath: out, isDirectory: true), started: Date())
}
guard let inputPath = args["--input"], let outputPath = args["--output"] else {
    fail("usage", "Usage: minums-reconstruct --probe | --input <dir> --output <dir>")
}

// MARK: - OBJ → GLB

struct ObjMesh {
    var positions: [Float] = []
    var normals: [Float] = []
    var uvs: [Float] = []
    var indices: [UInt32] = []
    var texture: URL?
}

/// Parse an OBJ (and its MTL's base-colour map) into indexed triangle arrays.
func readObj(_ url: URL) throws -> ObjMesh {
    let text = try String(contentsOf: url, encoding: .utf8)
    var v: [SIMD3<Float>] = []
    var vt: [SIMD2<Float>] = []
    var vn: [SIMD3<Float>] = []
    var mesh = ObjMesh()
    var lookup: [SIMD3<Int32>: UInt32] = [:]
    var mtl: String?

    func vertex(_ token: Substring) -> UInt32? {
        let parts = token.split(separator: "/", omittingEmptySubsequences: false)
        func idx(_ i: Int, _ n: Int) -> Int32 {
            guard i < parts.count, let k = Int32(parts[i]) else { return -1 }
            return k < 0 ? Int32(n) + k : k - 1
        }
        let key = SIMD3(idx(0, v.count), idx(1, vt.count), idx(2, vn.count))
        if let existing = lookup[key] { return existing }
        guard key.x >= 0, Int(key.x) < v.count else { return nil }
        let p = v[Int(key.x)]
        mesh.positions += [p.x, p.y, p.z]
        if key.y >= 0, Int(key.y) < vt.count {
            // OBJ's V axis points up; glTF's points down.
            mesh.uvs += [vt[Int(key.y)].x, 1 - vt[Int(key.y)].y]
        } else {
            mesh.uvs += [0, 0]
        }
        if key.z >= 0, Int(key.z) < vn.count {
            let n = vn[Int(key.z)]
            mesh.normals += [n.x, n.y, n.z]
        } else {
            mesh.normals += [0, 1, 0]
        }
        let i = UInt32(mesh.positions.count / 3 - 1)
        lookup[key] = i
        return i
    }

    for raw in text.split(whereSeparator: \.isNewline) {
        let line = raw.drop(while: { $0 == " " || $0 == "\t" })
        let f = line.split(separator: " ", omittingEmptySubsequences: true)
        guard let head = f.first else { continue }
        switch head {
        case "v" where f.count >= 4:
            v.append(SIMD3(Float(f[1]) ?? 0, Float(f[2]) ?? 0, Float(f[3]) ?? 0))
        case "vt" where f.count >= 3:
            vt.append(SIMD2(Float(f[1]) ?? 0, Float(f[2]) ?? 0))
        case "vn" where f.count >= 4:
            vn.append(SIMD3(Float(f[1]) ?? 0, Float(f[2]) ?? 0, Float(f[3]) ?? 0))
        case "f" where f.count >= 4:
            let ids = f.dropFirst().compactMap(vertex)
            guard ids.count >= 3 else { continue }
            for k in 1 ..< ids.count - 1 { mesh.indices += [ids[0], ids[k], ids[k + 1]] }
        case "mtllib" where f.count >= 2:
            mtl = f.dropFirst().joined(separator: " ")
        default:
            continue
        }
    }
    if let mtl {
        let mtlURL = url.deletingLastPathComponent().appendingPathComponent(mtl)
        if let m = try? String(contentsOf: mtlURL, encoding: .utf8) {
            for raw in m.split(whereSeparator: \.isNewline) {
                let f = raw.split(separator: " ", omittingEmptySubsequences: true)
                if f.first == "map_Kd", f.count >= 2 {
                    mesh.texture = url.deletingLastPathComponent().appendingPathComponent(String(f.last!))
                    break
                }
            }
        }
    }
    return mesh
}

/// Re-encode a texture as JPEG, at most `maxSize` px on its long edge.
func jpegTexture(_ url: URL, maxSize: Int) -> (Data, Int)? {
    guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
    let opts: [CFString: Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceThumbnailMaxPixelSize: maxSize,
        kCGImageSourceCreateThumbnailWithTransform: true,
    ]
    guard let img = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary) else { return nil }
    let data = NSMutableData()
    guard let dest = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
    CGImageDestinationAddImage(dest, img, [kCGImageDestinationLossyCompressionQuality: 0.88] as CFDictionary)
    guard CGImageDestinationFinalize(dest) else { return nil }
    return (data as Data, max(img.width, img.height))
}

func writeGlb(_ mesh: ObjMesh, to url: URL) throws -> (bytes: Int, textureSize: Int) {
    var bin = Data()
    var views: [[String: Any]] = []
    func align() { while bin.count % 4 != 0 { bin.append(0) } }
    func addView<T>(_ array: [T], target: Int?) -> Int {
        align()
        let offset = bin.count
        array.withUnsafeBytes { bin.append(contentsOf: $0) }
        var view: [String: Any] = ["buffer": 0, "byteOffset": offset, "byteLength": bin.count - offset]
        if let target { view["target"] = target }
        views.append(view)
        return views.count - 1
    }

    let count = mesh.positions.count / 3
    var lo = [Float](repeating: .greatestFiniteMagnitude, count: 3)
    var hi = [Float](repeating: -.greatestFiniteMagnitude, count: 3)
    for i in 0 ..< count {
        for a in 0 ..< 3 {
            lo[a] = min(lo[a], mesh.positions[i * 3 + a])
            hi[a] = max(hi[a], mesh.positions[i * 3 + a])
        }
    }
    let pos = addView(mesh.positions, target: 34962)
    let nrm = addView(mesh.normals, target: 34962)
    let uv = addView(mesh.uvs, target: 34962)
    let idx = addView(mesh.indices, target: 34963)
    let accessors: [[String: Any]] = [
        ["bufferView": pos, "componentType": 5126, "count": count, "type": "VEC3", "min": lo, "max": hi],
        ["bufferView": nrm, "componentType": 5126, "count": count, "type": "VEC3"],
        ["bufferView": uv, "componentType": 5126, "count": count, "type": "VEC2"],
        ["bufferView": idx, "componentType": 5125, "count": mesh.indices.count, "type": "SCALAR"],
    ]

    var material: [String: Any] = [
        "name": "scan",
        "pbrMetallicRoughness": ["metallicFactor": 0.0, "roughnessFactor": 0.8] as [String: Any],
    ]
    var json: [String: Any] = [:]
    var textureSize = 0
    if let tex = mesh.texture, let (jpeg, size) = jpegTexture(tex, maxSize: 2048) {
        let view = addView([UInt8](jpeg), target: nil)
        json["images"] = [["bufferView": view, "mimeType": "image/jpeg"]]
        json["samplers"] = [["magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071]]
        json["textures"] = [["sampler": 0, "source": 0]]
        material["pbrMetallicRoughness"] = ["metallicFactor": 0.0, "roughnessFactor": 0.8, "baseColorTexture": ["index": 0]] as [String: Any]
        textureSize = size
    }
    align()
    json["asset"] = ["version": "2.0", "generator": "Minums Object Capture (minums-reconstruct)"]
    json["scene"] = 0
    json["scenes"] = [["nodes": [0]]]
    json["nodes"] = [["mesh": 0, "name": "bottle"]]
    json["meshes"] = [["name": "bottle", "primitives": [["attributes": ["POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2], "indices": 3, "material": 0]]]]
    json["materials"] = [material]
    json["accessors"] = accessors
    json["bufferViews"] = views
    json["buffers"] = [["byteLength": bin.count]]

    var jsonData = try JSONSerialization.data(withJSONObject: json, options: [.sortedKeys])
    while jsonData.count % 4 != 0 { jsonData.append(0x20) }
    var out = Data()
    func u32(_ x: Int) { var v = UInt32(x).littleEndian; withUnsafeBytes(of: &v) { out.append(contentsOf: $0) } }
    u32(0x4654_6C67) // "glTF"
    u32(2)
    u32(12 + 8 + jsonData.count + 8 + bin.count)
    u32(jsonData.count)
    u32(0x4E4F_534A) // "JSON"
    out.append(jsonData)
    u32(bin.count)
    u32(0x004E_4942) // "BIN\0"
    out.append(bin)
    try out.write(to: url, options: .atomic)
    return (out.count, textureSize)
}

// MARK: - reconstruction

@available(macOS 13.0, *)
func describe(_ error: Error) -> (String, String) {
    if #available(macOS 14.0, *), let e = error as? PhotogrammetrySession.Error {
        switch e {
        case .invalidImages:
            return ("invalid_input", "The photos couldn't be read for reconstruction.")
        case .invalidOutput:
            return ("failed", "The model couldn't be written.")
        case .insufficientStorage:
            return ("out_of_storage", "There isn't enough free disk space to build the model.")
        @unknown default:
            break
        }
    }
    let text = "\(error)"
    if text.localizedCaseInsensitiveContains("not enough") || text.localizedCaseInsensitiveContains("insufficient")
        || text.localizedCaseInsensitiveContains("too few")
    {
        return ("insufficient_features", "Not enough matching detail between the photos. \(text)")
    }
    return ("failed", text)
}

@available(macOS 13.0, *)
func run() async {
    guard PhotogrammetrySession.isSupported else {
        fail("unsupported", "This Mac's graphics hardware doesn't support Object Capture.")
    }
    let input = URL(fileURLWithPath: inputPath, isDirectory: true)
    let output = URL(fileURLWithPath: outputPath, isDirectory: true)
    let raw = output.appendingPathComponent("raw", isDirectory: true)
    try? FileManager.default.createDirectory(at: raw, withIntermediateDirectories: true)

    var config = PhotogrammetrySession.Configuration()
    config.sampleOrdering = args["--ordering"] == "unordered" ? .unordered : .sequential
    config.featureSensitivity = args["--sensitivity"] == "high" ? .high : .normal
    config.isObjectMaskingEnabled = true

    let detail: PhotogrammetrySession.Request.Detail
    switch args["--detail"] ?? "reduced" {
    case "preview": detail = .preview
    case "medium": detail = .medium
    default: detail = .reduced
    }

    let started = Date()
    let session: PhotogrammetrySession
    do {
        session = try PhotogrammetrySession(input: input, configuration: config)
    } catch {
        let (code, message) = describe(error)
        fail(code, message)
    }
    emit(["event": "stage", "stage": "processing"])
    do {
        try session.process(requests: [.modelFile(url: raw, detail: detail)])
    } catch {
        let (code, message) = describe(error)
        fail(code, message)
    }

    var completed = false
    do {
        outputs: for try await message in session.outputs {
            switch message {
            case let .requestProgress(_, fraction):
                emit(["event": "progress", "fraction": fraction])
            case let .requestError(_, error):
                let (code, message) = describe(error)
                fail(code, message)
            case .requestComplete:
                completed = true
                emit(["event": "stage", "stage": "finishing"])
            case let .invalidSample(id, reason):
                emit(["event": "skipped", "sample": id, "reason": reason])
            case let .skippedSample(id):
                emit(["event": "skipped", "sample": id, "reason": "skipped"])
            case .automaticDownsampling:
                emit(["event": "note", "message": "Photos were downsampled to fit in memory."])
            case .processingCancelled:
                fail("cancelled", "Reconstruction was cancelled.")
            case .processingComplete:
                // The output stream stays open after this; leave the loop ourselves.
                break outputs
            default:
                if #available(macOS 14.0, *), case let .requestProgressInfo(_, info) = message {
                    var o: [String: Any] = ["event": "progressInfo"]
                    if let t = info.estimatedRemainingTime { o["remaining"] = t }
                    if let stage = info.processingStage { o["stage"] = "\(stage)" }
                    emit(o)
                } else if #available(macOS 14.0, *), case .stitchingIncomplete = message {
                    emit(["event": "note", "message": "Some photos couldn't be connected to the rest."])
                }
            }
        }
    } catch {
        let (code, message) = describe(error)
        fail(code, message)
    }
    guard completed else { fail("failed", "Reconstruction ended without a model.") }

    convert(raw: raw, output: output, started: started)
}

/// OBJ folder → model.glb, then report `done`.
func convert(raw: URL, output: URL, started: Date) -> Never {
    emit(["event": "stage", "stage": "converting"])
    try? FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
    let files = (try? FileManager.default.contentsOfDirectory(at: raw, includingPropertiesForKeys: nil)) ?? []
    guard let obj = files.first(where: { $0.pathExtension.lowercased() == "obj" }) else {
        fail("failed", "Object Capture didn't produce a mesh.")
    }
    do {
        let mesh = try readObj(obj)
        guard mesh.indices.count >= 3 else { fail("failed", "The reconstructed mesh is empty.") }
        let glb = output.appendingPathComponent("model.glb")
        let (bytes, textureSize) = try writeGlb(mesh, to: glb)
        if args["--keep-raw"] == nil { try? FileManager.default.removeItem(at: raw) }
        emit([
            "event": "done",
            "glb": glb.path,
            "triangles": mesh.indices.count / 3,
            "vertices": mesh.positions.count / 3,
            "textureSize": textureSize,
            "bytes": bytes,
            "seconds": Date().timeIntervalSince(started),
        ])
        exit(0)
    } catch {
        fail("failed", "The model couldn't be converted: \(error.localizedDescription)")
    }
}

// Cancellation: Minums sends SIGTERM; exit promptly (the session dies with us).
signal(SIGTERM) { _ in
    emit(["event": "error", "code": "cancelled", "message": "Reconstruction was cancelled."])
    exit(130)
}

// If Minums dies without cancelling (a crash, a force quit), stop too: a
// reconstruction left running would hold gigabytes of memory for minutes.
// An orphan is re-parented, so a changed parent pid means Minums is gone.
let parent = getppid()
let watchdog = DispatchSource.makeTimerSource(queue: .global(qos: .utility))
watchdog.schedule(deadline: .now() + 1, repeating: 1)
watchdog.setEventHandler {
    if getppid() != parent { exit(131) }
}
watchdog.resume()

if #available(macOS 13.0, *) {
    Task { await run() }
    dispatchMain()
} else {
    fail("unsupported", "Minums needs macOS 13 or later for Object Capture.")
}
