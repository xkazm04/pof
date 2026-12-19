//! Native tests of the kernel's three decoders against bytes the TypeScript encoders wrote (`tests/fixtures.mjs`
//! writes `tests/fixtures/`): every valid fixture decodes to what the TypeScript decoder read back from it
//! (`expected.json`), and every malformed one is refused with the TypeScript decoder's reason.

use std::fs;
use std::path::PathBuf;

use poof_kernel::codec::{
    decode_frame, decode_resources, decode_world, DecodeError, Kind, Layout, NormalSpace, ResourceCommand, Target, VertexColor, Wrap, ROLE_NAMES,
};

mod json;
use json::Value;

fn fixtures() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests").join("fixtures")
}

fn read(name: &str) -> Vec<u8> {
    fs::read(fixtures().join(name)).unwrap_or_else(|e| panic!("{name}: {e} (run node tests/fixtures.mjs)"))
}

fn expected() -> Value {
    json::parse(&String::from_utf8(read("expected.json")).unwrap()).unwrap()
}

/// FNV-1a, as `fixtures.mjs` hashes byte arrays.
fn fnv(bytes: &[u8]) -> u32 {
    bytes.iter().fold(0x811c_9dc5u32, |h, b| (h ^ u32::from(*b)).wrapping_mul(0x0100_0193))
}

fn blob(bytes: &[u8], want: &Value, what: &str) {
    assert_eq!(bytes.len() as f64, want["length"].num(), "{what}: length");
    assert_eq!(f64::from(fnv(bytes)), want["hash"].num(), "{what}: hash");
}

fn u32s(v: &Value) -> Vec<u32> {
    v.arr().iter().map(|x| x.num() as u32).collect()
}

fn f32s(v: &Value) -> Vec<f32> {
    v.arr().iter().map(|x| x.num() as f32).collect()
}

#[test]
fn the_resource_batch_decodes_to_what_typescript_read() {
    let bytes = read("resources.bin");
    let b = decode_resources(&bytes).unwrap();
    let want = &expected()["valid"]["resources"];
    assert_eq!(f64::from(b.seq), want["seq"].num());
    let commands = want["commands"].arr();
    assert_eq!(b.commands.len(), commands.len());
    let mut seen = Vec::new();
    for (c, w) in b.commands.iter().zip(commands) {
        assert_eq!(f64::from(c.id()), w["id"].num());
        match c {
            ResourceCommand::CreateMesh(m) => {
                assert_eq!(w["op"].str(), "createMesh");
                assert_eq!(m.layout.name(), w["layout"].str());
                blob(m.vertices, &w["vertices"], "vertices");
                assert_eq!(m.decode.to_vec(), f32s(&w["decode"]));
                assert_eq!(if m.wide { 32.0 } else { 16.0 }, w["indexWidth"].num());
                let lods = w["lods"].arr();
                assert_eq!(m.lods.len(), lods.len());
                for (l, lw) in m.lods.iter().zip(lods) {
                    let indices: Vec<u32> = (0..l.index_count as usize).map(|j| l.index(m.wide, j).unwrap()).collect();
                    assert_eq!(indices, u32s(&lw["indices"]));
                    assert_eq!(l.parts, u32s(&lw["parts"]));
                }
                seen.push(format!("mesh-{}-{}-{}", m.layout.name(), if m.wide { 32 } else { 16 }, m.lods.len()));
            }
            ResourceCommand::CreateTexture(t) => {
                assert_eq!(w["op"].str(), "createTexture");
                assert_eq!(t.target.name(), w["target"].str());
                assert_eq!(t.srgb, w["srgb"].bool());
                assert_eq!((f64::from(t.width), f64::from(t.height)), (w["width"].num(), w["height"].num()));
                let levels = w["levels"].arr();
                assert_eq!(t.levels.len(), levels.len());
                for (k, (l, lw)) in t.levels.iter().zip(levels).enumerate() {
                    blob(l, lw, &format!("{} level {k}", t.target.name()));
                }
                seen.push(format!("texture-{}", t.target.name()));
            }
            ResourceCommand::CreateMaterial(m) => {
                assert_eq!(w["op"].str(), "createMaterial");
                assert_eq!(m.base_color.iter().map(|v| f64::from(*v)).collect::<Vec<_>>(), w["baseColor"].arr().iter().map(Value::num).collect::<Vec<_>>());
                assert_eq!(m.textures.to_vec(), u32s(&w["textures"]));
                assert_eq!(m.uv.to_vec(), f32s(&w["uv"]));
                let wrap = match m.wrap {
                    Wrap::Repeat => "repeat",
                    Wrap::Clamp => "clamp",
                };
                let tint = match m.vertex_color {
                    VertexColor::None => "none",
                    VertexColor::Tint => "tint",
                };
                let normals = match m.normal_space {
                    NormalSpace::Tangent => "tangent",
                    NormalSpace::World => "world",
                    NormalSpace::None => "none",
                };
                assert_eq!((wrap, tint, normals), (w["wrap"].str(), w["vertexColor"].str(), w["normalSpace"].str()));
                seen.push(format!("material-{wrap}-{tint}-{normals}"));
            }
            ResourceCommand::Release { kind, .. } => {
                assert_eq!(w["op"].str(), "release");
                assert_eq!(kind.name(), w["kind"].str());
                seen.push(format!("release-{}", kind.name()));
            }
        }
    }
    // What the fixture is meant to cover is really in it.
    for must in [
        "mesh-pms1-16-1", "mesh-pms1-32-1", "mesh-pms1-16-3", "mesh-terrain-16-1", "texture-bc7", "texture-astc4x4", "texture-etc2", "texture-rgba8",
        "material-clamp-tint-world", "material-repeat-none-tangent", "material-repeat-none-none", "release-mesh", "release-material", "release-texture",
    ] {
        assert!(seen.iter().any(|s| s == must), "the fixture has no {must}: {seen:?}");
    }
    // The large arrays are views into the input, not copies.
    let range = bytes.as_ptr_range();
    for c in &b.commands {
        if let ResourceCommand::CreateTexture(t) = c {
            assert!(t.levels.iter().all(|l| range.contains(&l.as_ptr())));
        }
        if let ResourceCommand::CreateMesh(m) = c {
            assert!(range.contains(&m.vertices.as_ptr()));
        }
    }
}

#[test]
fn the_world_batch_decodes_with_its_parts() {
    let b = decode_world(&read("world.bin")).unwrap();
    let want = &expected()["valid"]["world"];
    let c = &want["create"];
    assert_eq!(f64::from(b.revision), want["revision"].num());
    assert_eq!(b.create_handles, u32s(&c["handles"]));
    assert_eq!(b.create_entity_ids, u32s(&c["entityIds"]));
    assert_eq!(b.create_meshes, u32s(&c["meshes"]));
    assert_eq!(b.create_materials, u32s(&c["materials"]));
    assert_eq!(b.create_parts, u32s(&c["parts"]));
    assert_eq!(b.create_parts, vec![0, 2, 1]);
    assert_eq!(b.create_bounds_radii, f32s(&c["boundsRadii"]));
    assert_eq!(b.create_transforms, f32s(&c["transforms"]));
    assert_eq!(b.transform_handles, u32s(&want["transform"]["handles"]));
    assert_eq!(b.transform_transforms, f32s(&want["transform"]["transforms"]));
    assert_eq!(b.destroy_handles, u32s(&want["destroy"]["handles"]));
}

#[test]
fn every_frame_decodes_with_its_list_and_debug_role() {
    let all = expected();
    let mut roles = Vec::new();
    for name in ["frame-plain", "frame-list", "frame-role-baseColor", "frame-role-normal", "frame-role-orm", "frame-role-emissive", "frame-role-light"] {
        let f = decode_frame(&read(&format!("{name}.bin"))).unwrap();
        let w = &all["valid"][name];
        assert_eq!((f64::from(f.frame), f64::from(f.tick), f64::from(f.alpha)), (w["frame"].num(), w["tick"].num(), w["alpha"].num()), "{name}");
        assert_eq!((f64::from(f.width), f64::from(f.height), f.reset_history), (w["width"].num(), w["height"].num(), w["resetHistory"].bool()), "{name}");
        assert_eq!(f.view.to_vec(), f32s(&w["view"]), "{name}");
        assert_eq!(f.projection.to_vec(), f32s(&w["projection"]), "{name}");
        match (&f.draw, &w["draw"]) {
            (None, Value::Null) => {}
            (Some(d), list) => {
                assert_eq!(d.handles, u32s(&list["handles"]), "{name}");
                assert_eq!(d.lods.iter().map(|v| u32::from(*v)).collect::<Vec<_>>(), u32s(&list["lods"]), "{name}");
            }
            (None, _) => panic!("{name}: the list is missing"),
        }
        match (f.debug_role, &w["debugRole"]) {
            (None, Value::Null) => {}
            (Some(r), role) => {
                assert_eq!(ROLE_NAMES[r], role.str(), "{name}");
                roles.push(r);
            }
            (None, _) => panic!("{name}: the debug role is missing"),
        }
    }
    assert_eq!(roles, vec![0, 1, 2, 3, 4]);
}

#[test]
fn every_malformed_fixture_is_refused_with_the_typescript_reason() {
    let all = expected();
    let cases = all["malformed"].arr();
    assert!(cases.len() >= 30);
    let mut reasons = std::collections::BTreeSet::new();
    for case in cases {
        let bytes = read(case["file"].str());
        let got: Result<(), DecodeError> = match case["layout"].str() {
            "world" => decode_world(&bytes).map(|_| ()),
            "resources" => decode_resources(&bytes).map(|_| ()),
            "frame" => decode_frame(&bytes).map(|_| ()),
            other => panic!("unknown layout {other}"),
        };
        let reason = got.err().map(|e| e.to_string()).unwrap_or_else(|| "ok".to_string());
        assert_eq!(reason, case["reason"].str(), "{}", case["file"].str());
        reasons.insert(format!("{} {}", case["layout"].str(), reason));
    }
    // One refusal per reason each layout can give.
    for must in [
        "world truncated", "world bad-magic", "world bad-reserved", "world bad-length", "resources truncated", "resources bad-magic", "resources bad-length",
        "resources bad-reserved", "resources bad-op", "resources bad-kind", "resources bad-layout", "resources bad-index-width", "resources bad-target",
        "resources bad-enum", "frame truncated", "frame bad-magic", "frame bad-flags", "frame bad-length", "frame bad-reserved",
    ] {
        assert!(reasons.contains(must), "no malformed fixture for {must}");
    }
}

#[test]
fn no_prefix_of_any_fixture_panics_a_decoder() {
    let mut names: Vec<String> = ["resources", "world", "frame-plain", "frame-list", "frame-role-orm"].iter().map(|n| format!("{n}.bin")).collect();
    names.extend(expected()["malformed"].arr().iter().map(|c| c["file"].str().to_string()));
    for name in names {
        let bytes = read(&name);
        for n in 0..=bytes.len() {
            let _ = decode_world(&bytes[..n]);
            let _ = decode_resources(&bytes[..n]);
            let _ = decode_frame(&bytes[..n]);
        }
    }
}

#[test]
fn the_boundary_two_probe_fixtures_decode() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/engine-render3d/test/fixtures");
    let w = decode_world(&fs::read(dir.join("probe-world-pwc2.bin")).unwrap()).unwrap();
    assert_eq!((w.revision, w.create_handles.len(), w.create_entity_ids[0], w.create_entity_ids[103]), (1, 104, 101, 1099));
    assert!(w.create_parts.iter().all(|p| *p == 0));
    let bytes = fs::read(dir.join("probe-resources-prs2.bin")).unwrap();
    let r = decode_resources(&bytes).unwrap();
    assert_eq!(r.seq, 1);
    let ResourceCommand::CreateMesh(m) = &r.commands[0] else { panic!("expected a mesh first") };
    assert_eq!((m.layout, m.wide, m.vertices.len(), m.lods.len(), m.lods[0].index_count, m.lods[0].parts.clone()), (Layout::Pms1, false, 96, 1, 6, vec![0, 6]));
    assert!(r.commands.iter().skip(1).all(|c| matches!(c, ResourceCommand::CreateMaterial(_))));
    let f = decode_frame(&fs::read(dir.join("probe-frame-pfr2.bin")).unwrap()).unwrap();
    assert_eq!((f.width, f.height, f.reset_history, f.debug_role), (256, 256, true, None));
    assert_eq!(f.draw.map(|d| d.handles.len()), Some(104));
    // Codes the fixtures cannot be wrong about.
    assert_eq!(Target::ALL.map(Target::name), ["bc7", "astc4x4", "etc2", "rgba8"]);
    assert_eq!([Kind::Mesh, Kind::Material, Kind::Texture].map(Kind::name), ["mesh", "material", "texture"]);
}
