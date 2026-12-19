//! Native tests of the kernel's executor rules: the world's batch rules, the resource rules and ledger in TypeScript's
//! order and wording, the texture level rules, the viewport rule, and the draw plan, whose cases mirror
//! `engine-render3d/test/drawPlan.test.ts` one for one.

use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

use poof_kernel::codec::{
    decode_frame, decode_world, Kind, Layout, Lod, MaterialCommand, MeshCommand, NormalSpace, ResourceBatch, ResourceCommand, Target, TextureCommand,
    VertexColor, WorldBatch, Wrap,
};
use poof_kernel::textures::{full_chain, level_bytes, level_copy, level_size, LevelCopy};
use poof_kernel::world::{
    command_violation, material_ready, pack_instances, plan_draw, viewport_error, DrawPlan, Held, Ledger, Limits, MeshShape, World, INSTANCE_BYTES,
};

// ---- the world -----------------------------------------------------------------------------------------------------

fn batch(revision: u32) -> WorldBatch {
    WorldBatch { revision, ..WorldBatch::default() }
}

fn create(b: &mut WorldBatch, handle: u32, entity: u32, mesh: u32, material: u32, part: u32) {
    b.create_handles.push(handle);
    b.create_entity_ids.push(entity);
    b.create_meshes.push(mesh);
    b.create_materials.push(material);
    b.create_parts.push(part);
    b.create_bounds_radii.push(1.0);
    let mut t = [0.0f32; 16];
    t[0] = handle as f32;
    b.create_transforms.extend_from_slice(&t);
}

#[test]
fn world_refuses_a_revision_gap_and_stays_unchanged() {
    let mut w = World::new(8);
    let mut b = batch(2);
    create(&mut b, 1, 10, 1, 1, 0);
    assert_eq!(w.apply(&b).unwrap_err().to_string(), "revision-gap:0");
    assert_eq!((w.revision(), w.count()), (0, 0));
    let mut b1 = batch(1);
    create(&mut b1, 1, 10, 1, 1, 0);
    assert_eq!(w.apply(&b1).unwrap(), 1);
    assert_eq!(w.apply(&b1).unwrap_err().to_string(), "revision-gap:0");
    assert_eq!((w.revision(), w.count()), (1, 1));
}

#[test]
fn world_applies_destroys_then_creates_then_transforms_and_moves_the_part_with_its_row() {
    let mut w = World::new(2);
    let mut b1 = batch(1);
    create(&mut b1, 1, 10, 1, 1, 4);
    create(&mut b1, 2, 20, 1, 1, 5);
    w.apply(&b1).unwrap();
    // Full: destroying 1 makes room for 3 in the same batch, and 3 may be transformed in it.
    let mut b2 = batch(2);
    b2.destroy_handles.push(1);
    create(&mut b2, 3, 30, 1, 1, 6);
    b2.transform_handles.push(3);
    b2.transform_transforms.extend_from_slice(&[7.0; 16]);
    assert_eq!(w.apply(&b2).unwrap(), 2);
    assert_eq!(w.handles(), &[2, 3]);
    assert_eq!(w.parts(), &[5, 6]); // row 1's part moved into row 0 with it
    assert_eq!(w.transform(1)[0], 7.0);
    assert_eq!(w.entity_ids()[0], 20);
}

#[test]
fn world_refusals_name_their_section_index_and_change_nothing() {
    let mut w = World::new(3);
    let mut b1 = batch(1);
    create(&mut b1, 1, 10, 1, 1, 0);
    create(&mut b1, 2, 20, 1, 1, 0);
    w.apply(&b1).unwrap();

    let mut dup = batch(2);
    dup.destroy_handles.push(1);
    create(&mut dup, 5, 50, 1, 1, 0);
    create(&mut dup, 1, 11, 1, 1, 0);
    assert_eq!(w.apply(&dup).unwrap_err().to_string(), "duplicate-handle:1");
    let mut live_dup = batch(2);
    create(&mut live_dup, 2, 21, 1, 1, 0);
    assert_eq!(w.apply(&live_dup).unwrap_err().to_string(), "duplicate-handle:0");
    let mut stale_t = batch(2);
    stale_t.destroy_handles.push(2);
    stale_t.transform_handles.extend_from_slice(&[1, 2]);
    stale_t.transform_transforms.extend_from_slice(&[0.0; 32]);
    assert_eq!(w.apply(&stale_t).unwrap_err().to_string(), "stale-handle:1");
    let mut zero = batch(2);
    create(&mut zero, 0, 1, 1, 1, 0);
    assert_eq!(w.apply(&zero).unwrap_err().to_string(), "stale-handle:0");
    let mut stale_d = batch(2);
    stale_d.destroy_handles.extend_from_slice(&[1, 9]);
    assert_eq!(w.apply(&stale_d).unwrap_err().to_string(), "stale-handle:1");
    let mut twice = batch(2);
    twice.destroy_handles.extend_from_slice(&[1, 1]);
    assert_eq!(w.apply(&twice).unwrap_err().to_string(), "stale-handle:1");
    let mut cap = batch(2);
    create(&mut cap, 3, 30, 1, 1, 0);
    create(&mut cap, 4, 40, 1, 1, 0);
    assert_eq!(w.apply(&cap).unwrap_err().to_string(), "capacity:1");
    let mut short = batch(2);
    create(&mut short, 3, 30, 1, 1, 0);
    short.create_parts.clear(); // a parts column shorter than the handles
    assert_eq!(w.apply(&short).unwrap_err().to_string(), "malformed:0");
    let mut gap_and_short = batch(9);
    gap_and_short.transform_handles.push(1);
    assert_eq!(w.apply(&gap_and_short).unwrap_err().to_string(), "malformed:0");

    assert_eq!((w.revision(), w.count()), (1, 2));
    assert_eq!(w.handles(), &[1, 2]);
    assert_eq!(w.entity_ids()[0], 10);
}

#[test]
fn the_decoded_world_fixture_applies() {
    let bytes = fs::read(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/world.bin")).unwrap();
    let mut b = decode_world(&bytes).unwrap();
    // The fixture transforms a handle it does not create and destroys one that is not live: as revision 1 of an empty
    // world it is refused, naming the first broken entry, and changes nothing.
    let mut w = World::new(16);
    b.revision = 1;
    assert_eq!(w.apply(&b).unwrap_err().to_string(), "stale-handle:0"); // destroy of handle 2
    b.destroy_handles.clear();
    assert_eq!(w.apply(&b).unwrap_err().to_string(), "stale-handle:1"); // transform of handle 9
    b.transform_handles.truncate(1);
    b.transform_transforms.truncate(16);
    assert_eq!(w.apply(&b).unwrap(), 1);
    assert_eq!(w.parts(), &[0, 2, 1]);
    assert_eq!(w.transform(0)[0], 100.0);
}

// ---- resource rules ---------------------------------------------------------------------------------------------------

/// pms1 vertices of 24 bytes each.
fn pms1(n: usize) -> Vec<u8> {
    vec![0u8; n * 24]
}

fn u16s(v: &[u16]) -> Vec<u8> {
    v.iter().flat_map(|x| x.to_le_bytes()).collect()
}

fn u32b(v: &[u32]) -> Vec<u8> {
    v.iter().flat_map(|x| x.to_le_bytes()).collect()
}

fn mesh<'a>(id: u32, vertices: &'a [u8], lods: Vec<Lod<'a>>) -> ResourceCommand<'a> {
    ResourceCommand::CreateMesh(MeshCommand { id, layout: Layout::Pms1, vertices, decode: [0.0, 0.0, 0.0, 1.0, 1.0, 1.0, 0.0, 0.0, 1.0, 1.0], wide: false, lods })
}

fn lod<'a>(index_bytes: &'a [u8], index_count: u32, parts: &[u32]) -> Lod<'a> {
    Lod { index_bytes, index_count, parts: parts.to_vec() }
}

fn material(id: u32, textures: [u32; 5]) -> ResourceCommand<'static> {
    ResourceCommand::CreateMaterial(MaterialCommand {
        id, base_color: [1, 2, 3, 4], textures, uv: [1.0, 1.0, 0.0, 0.0], wrap: Wrap::Repeat, vertex_color: VertexColor::None, normal_space: NormalSpace::None,
    })
}

fn texture<'a>(id: u32, target: Target, width: u32, height: u32, levels: Vec<&'a [u8]>) -> ResourceCommand<'a> {
    ResourceCommand::CreateTexture(TextureCommand { id, target, srgb: true, width, height, levels })
}

#[allow(non_snake_case)]
fn LIMITS_RGBA8() -> Limits {
    Limits { max_texture_size: 64, texture_targets: vec![Target::Bc7, Target::Rgba8] }
}

fn violation(c: &ResourceCommand<'_>) -> String {
    command_violation(c, 3, Some(&LIMITS_RGBA8())).unwrap_or_default()
}

#[test]
fn mesh_rules_in_typescript_order_and_wording() {
    let v4 = pms1(4);
    let six = u16s(&[0, 1, 2, 0, 2, 3]);
    let past = u16s(&[0, 1, 4]);
    let wide = u32b(&[0, 1, u32::MAX]);
    assert_eq!(violation(&mesh(0, &v4, vec![lod(&six, 6, &[0, 6])])), "command 3: id must be an integer in 1..4294967295");
    assert_eq!(violation(&mesh(1, &v4[..30], vec![lod(&six, 6, &[0, 6])])), "command 3: vertices must be a non-empty multiple of the pms1 stride 24");
    assert_eq!(violation(&mesh(1, &[], vec![lod(&six, 6, &[0, 6])])), "command 3: vertices must be a non-empty multiple of the pms1 stride 24");
    let mut nan = mesh(1, &v4, vec![lod(&six, 6, &[0, 6])]);
    if let ResourceCommand::CreateMesh(m) = &mut nan {
        m.decode[4] = f32::NAN;
    }
    assert_eq!(violation(&nan), "command 3: decode must be ten finite numbers on pms1");
    if let ResourceCommand::CreateMesh(m) = &mut nan {
        m.layout = Layout::Terrain; // decode is ignored on terrain, but 96 bytes is not a multiple of 20
    }
    assert_eq!(violation(&nan), "command 3: vertices must be a non-empty multiple of the terrain stride 20");
    assert_eq!(violation(&mesh(1, &v4, vec![])), "command 3: a mesh needs at least one LOD");
    assert_eq!(violation(&mesh(1, &v4, vec![lod(&six, 6, &[])])), "command 3: LOD 0 needs at least one part");
    assert_eq!(violation(&mesh(1, &v4, vec![lod(&six, 6, &[0, 6]), lod(&six, 6, &[0, 3, 3, 3])])), "command 3: LOD 1 has 2 parts, LOD 0 has 1");
    assert_eq!(violation(&mesh(1, &v4, vec![lod(&six, 6, &[3, 6])])), "command 3: LOD 0 part 0 runs past its 6 indices");
    assert_eq!(violation(&mesh(1, &v4, vec![lod(&six, 6, &[u32::MAX, 6])])), "command 3: LOD 0 part 0 runs past its 6 indices");
    assert_eq!(violation(&mesh(1, &v4, vec![lod(&six, 6, &[0, 4])])), "command 3: LOD 0 part 0 count 4 is not a multiple of 3");
    assert_eq!(violation(&mesh(1, &v4, vec![lod(&past, 3, &[0, 3])])), "command 3: LOD 0 index 4 at 2 is not below the vertex count 4");
    let mut w = mesh(1, &v4, vec![lod(&wide, 3, &[0, 3])]);
    if let ResourceCommand::CreateMesh(m) = &mut w {
        m.wide = true;
    }
    assert_eq!(violation(&w), "command 3: LOD 0 index 4294967295 at 2 is not below the vertex count 4");
    // A part may cover no index at all, and a LOD may have indices no part draws.
    assert_eq!(violation(&mesh(1, &v4, vec![lod(&six, 6, &[0, 0, 3, 3])])), "");
}

#[test]
fn texture_rules_in_typescript_order_and_wording() {
    let l0 = vec![0u8; 16 * 16 * 4];
    let (l1, l2, l3, l4) = (vec![0u8; 256], vec![0u8; 64], vec![0u8; 16], vec![0u8; 4]);
    let full: Vec<&[u8]> = vec![&l0, &l1, &l2, &l3, &l4];
    assert_eq!(violation(&texture(5, Target::Rgba8, 16, 16, full.clone())), "");
    assert_eq!(violation(&texture(5, Target::Etc2, 16, 16, full.clone())), "command 3: texture target etc2 is not supported by this executor");
    assert_eq!(command_violation(&texture(5, Target::Etc2, 16, 16, vec![&l1]), 0, None), None); // no limits: no target list, no side limit
    assert_eq!(violation(&texture(5, Target::Rgba8, 0, 16, full.clone())), "command 3: texture sides must be integers of at least 1");
    assert_eq!(violation(&texture(5, Target::Rgba8, 16, 16, vec![])), "command 3: a texture needs at least one level");
    let six: Vec<&[u8]> = vec![&l0, &l1, &l2, &l3, &l4, &l4];
    assert_eq!(violation(&texture(5, Target::Rgba8, 16, 16, six)), "command 3: 6 levels is more than the full chain of 5");
    assert_eq!(violation(&texture(5, Target::Bc7, 6, 8, vec![&l2])), "command 3: on a block target both sides must be multiples of 4");
    let big = vec![0u8; 128 * 4];
    assert_eq!(violation(&texture(5, Target::Rgba8, 128, 1, vec![&big])), "command 3: texture sides must be at most maxTextureSize 64");
    assert_eq!(violation(&texture(5, Target::Rgba8, 16, 16, vec![&l0, &l2])), "command 3: level 1 is 64 bytes, levelBytes says 256");
    let bc = vec![0u8; 16];
    assert_eq!(violation(&texture(5, Target::Bc7, 4, 4, vec![&bc, &bc, &bc])), ""); // 4 x 4, 2 x 2, 1 x 1: one block each
}

#[test]
fn material_rules_and_the_presence_rule() {
    let mut m = material(9, [1, 0, 0, 0, u32::MAX]);
    assert_eq!(violation(&m), "");
    if let ResourceCommand::CreateMaterial(c) = &mut m {
        c.uv[2] = f32::INFINITY;
    }
    assert_eq!(violation(&m), "command 3: uv must be four finite numbers");
    assert!(material_ready(&[0, 0, 0, 0, 0], |_| false));
    assert!(material_ready(&[3, 0, 7, 0, 0], |t| t == 3 || t == 7));
    assert!(!material_ready(&[3, 0, 7, 0, 0], |t| t == 3));
    assert_eq!(command_violation(&ResourceCommand::Release { kind: Kind::Texture, id: 0 }, 1, None).unwrap(), "command 1: id must be an integer in 1..4294967295");
}

#[test]
fn ledger_seq_then_the_first_broken_rule_in_command_order() {
    let mut l = Ledger::new();
    let held = Held { meshes: [1].into_iter().collect(), ..Held::default() };
    let b = |seq: u32, commands: Vec<ResourceCommand<'static>>| ResourceBatch { seq, commands };
    let check = |l: &Ledger, b: &ResourceBatch<'_>| l.check(b, &held, Some(&LIMITS_RGBA8())).map_err(|(r, d)| format!("{r}: {d}"));
    assert_eq!(check(&l, &b(2, vec![])).unwrap_err(), "seq-gap: expected seq 1, got 2");
    assert_eq!(check(&l, &b(0, vec![])).unwrap_err(), "seq-gap: expected seq 1, got 0");
    let bad = || {
        let mut m = material(4, [0; 5]);
        if let ResourceCommand::CreateMaterial(c) = &mut m {
            c.uv[0] = f32::NAN;
        }
        m
    };
    // The refusal-order cases: a broken rule before a release of an unknown id is failed; the other way round unknown-id.
    assert!(check(&l, &b(1, vec![bad(), ResourceCommand::Release { kind: Kind::Mesh, id: 77 }])).unwrap_err().starts_with("failed: command 0:"));
    assert_eq!(check(&l, &b(1, vec![ResourceCommand::Release { kind: Kind::Mesh, id: 77 }, bad()])).unwrap_err(), "unknown-id: release of mesh 77, which is not held");
    // Releases walk a shadow of the held ids: created earlier in the batch, or held, is fine; twice is not.
    assert!(check(&l, &b(1, vec![material(4, [0; 5]), ResourceCommand::Release { kind: Kind::Material, id: 4 }, ResourceCommand::Release { kind: Kind::Mesh, id: 1 }])).is_ok());
    assert_eq!(
        check(&l, &b(1, vec![ResourceCommand::Release { kind: Kind::Mesh, id: 1 }, ResourceCommand::Release { kind: Kind::Mesh, id: 1 }])).unwrap_err(),
        "unknown-id: release of mesh 1, which is not held"
    );
    assert_eq!(check(&l, &b(1, vec![ResourceCommand::Release { kind: Kind::Texture, id: 1 }])).unwrap_err(), "unknown-id: release of texture 1, which is not held");
    let ok = b(1, vec![material(4, [0; 5])]);
    assert!(check(&l, &ok).is_ok());
    l.commit(&ok);
    assert_eq!(l.seq(), 1);
    assert_eq!(check(&l, &b(1, vec![])).unwrap_err(), "seq-gap: expected seq 2, got 1");
}

#[test]
fn texture_level_rules() {
    assert_eq!(level_size(16, 4, 3), (2, 1));
    assert_eq!(level_size(1, 1, 40), (1, 1));
    assert_eq!(level_bytes(Target::Rgba8, 16, 16, 0), 1024);
    assert_eq!(level_bytes(Target::Bc7, 16, 16, 3), 16); // 2 x 2 is one block
    assert_eq!(level_bytes(Target::Astc4x4, 12, 8, 0), 3 * 2 * 16);
    assert_eq!(level_bytes(Target::Rgba8, u32::MAX, u32::MAX, 0), u64::MAX); // saturates: no side can overflow it
    assert_eq!((full_chain(1, 1), full_chain(16, 16), full_chain(17, 3), full_chain(1, 4096)), (1, 5, 5, 13));
    assert_eq!(level_copy(Target::Bc7, 16, 16, 3), LevelCopy { bytes_per_row: 16, rows: 1, width: 4, height: 4 });
    assert_eq!(level_copy(Target::Rgba8, 16, 8, 1), LevelCopy { bytes_per_row: 32, rows: 4, width: 8, height: 4 });
    for t in Target::ALL {
        for l in 0..5 {
            let c = level_copy(t, 16, 16, l);
            assert_eq!(u64::from(c.bytes_per_row) * u64::from(c.rows), level_bytes(t, 16, 16, l));
        }
    }
}

#[test]
fn the_viewport_rule_refuses_and_never_clamps() {
    assert_eq!(viewport_error(320, 180, 8192), None);
    assert_eq!(viewport_error(8192, 1, 8192), None);
    assert_eq!(viewport_error(0, 180, 8192).unwrap(), "viewport 0x180 is outside 1..8192");
    assert_eq!(viewport_error(320, 8193, 8192).unwrap(), "viewport 320x8193 is outside 1..8192");
}

// ---- the draw plan: the cases of drawPlan.test.ts ----------------------------------------------------------------------

fn probe_world() -> (World, Vec<u32>) {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/engine-render3d/test/fixtures");
    let b = decode_world(&fs::read(dir.join("probe-world-pwc2.bin")).unwrap()).unwrap();
    let mut w = World::new(256);
    w.apply(&b).unwrap();
    let f = decode_frame(&fs::read(dir.join("probe-frame-pfr2.bin")).unwrap()).unwrap();
    (w, f.draw.unwrap().handles)
}

#[allow(non_snake_case)]
fn QUAD(id: u32) -> Option<MeshShape> {
    (id == 1).then_some(MeshShape { lods: 1, parts: 1 })
}
/// Materials 1..4 are held and ready.
#[allow(non_snake_case)]
fn READY(id: u32) -> Option<bool> {
    (1..=4).contains(&id).then_some(true)
}

/// (mesh, lod, part, material, first, count) per group.
fn summary(p: &DrawPlan) -> Vec<(u32, usize, usize, u32, usize, usize)> {
    p.groups.iter().map(|g| (g.mesh, g.lod, g.part, g.material, g.first, g.rows.len())).collect()
}

fn counts(p: &DrawPlan) -> (usize, usize, usize) {
    (p.instances, p.skipped, p.ignored)
}

fn zeros(n: usize) -> Vec<u8> {
    vec![0; n]
}

#[test]
fn plan_groups_the_probe_scene_by_mesh_lod_part_and_material_in_first_seen_order() {
    let (w, list) = probe_world();
    let p = plan_draw(&w, Some((&list, &zeros(list.len()))), QUAD, READY);
    assert_eq!(summary(&p), vec![(1, 0, 0, 1, 0, 1), (1, 0, 0, 2, 1, 101), (1, 0, 0, 4, 102, 1), (1, 0, 0, 3, 103, 1)]);
    assert_eq!(counts(&p), (104, 0, 0));
}

#[test]
fn plan_after_the_destroy_step_ignores_and_counts_the_destroyed_handle_still_listed() {
    let (mut w, list) = probe_world();
    let mut destroy = batch(2);
    destroy.destroy_handles.push(list[0]);
    w.apply(&destroy).unwrap();
    let p = plan_draw(&w, Some((&list, &zeros(list.len()))), QUAD, READY);
    assert_eq!(summary(&p).iter().map(|g| (g.3, g.4, g.5)).collect::<Vec<_>>(), vec![(2, 0, 101), (4, 101, 1), (3, 102, 1)]);
    assert_eq!(counts(&p), (103, 0, 1));
}

#[test]
fn plan_draws_exactly_a_listed_subset_in_list_order_and_no_list_draws_every_row() {
    let (w, list) = probe_world();
    let subset = [list[3], list[0], 99_999];
    let p = plan_draw(&w, Some((&subset, &zeros(3))), QUAD, READY);
    assert_eq!(counts(&p), (2, 0, 1)); // 99 999 is not live: ignored
    let ids: Vec<u32> = p.groups.iter().flat_map(|g| g.rows.iter().map(|r| w.entity_ids()[*r])).collect();
    assert_eq!(ids, vec![103, 101]); // grouped by material: list order within the groups' first-seen order
    let all = plan_draw(&w, None, QUAD, READY);
    assert_eq!(counts(&all), (104, 0, 0));
}

#[test]
fn plan_skips_and_counts_absent_meshes_absent_materials_and_materials_not_ready() {
    let (w, list) = probe_world();
    let l = zeros(list.len());
    let no4 = plan_draw(&w, Some((&list, &l)), QUAD, |id| if id == 4 { None } else { READY(id) });
    assert_eq!((counts(&no4), no4.groups.len()), ((103, 1, 0), 3));
    let not_ready = plan_draw(&w, Some((&list, &l)), QUAD, |id| READY(id).map(|_| id != 2));
    assert_eq!((not_ready.instances, not_ready.skipped), (3, 101));
    let no_mesh = plan_draw(&w, Some((&list, &l)), |_| None, READY);
    assert_eq!((no_mesh.groups.len(), counts(&no_mesh)), (0, (0, 104, 0)));
}

/// Five rows of mesh 1 (3 LODs, 2 parts): parts 0, 1, 0, 2, 1; materials 1, 1, 2, 1, 1.
fn lod_world() -> World {
    let mut w = World::new(8);
    let mut b = batch(1);
    for (k, (part, material)) in [(0, 1), (1, 1), (0, 2), (2, 1), (1, 1)].into_iter().enumerate() {
        let h = k as u32 + 1;
        create(&mut b, h, h * 10, 1, material, part);
    }
    w.apply(&b).unwrap();
    w
}

#[allow(non_snake_case)]
fn THREE_LODS(id: u32) -> Option<MeshShape> {
    (id == 1).then_some(MeshShape { lods: 3, parts: 2 })
}

#[test]
fn plan_takes_each_rows_lod_from_the_list_clamps_past_the_last_and_skips_a_missing_part() {
    let w = lod_world();
    let p = plan_draw(&w, Some((&[1, 2, 3, 4, 5], &[1, 1, 1, 0, 9])), THREE_LODS, READY);
    let got: Vec<(usize, usize, u32, usize, Vec<u32>)> =
        p.groups.iter().map(|g| (g.lod, g.part, g.material, g.first, g.rows.iter().map(|r| w.entity_ids()[*r]).collect())).collect();
    assert_eq!(got, vec![(1, 0, 1, 0, vec![10]), (1, 0, 2, 1, vec![30]), (1, 1, 1, 2, vec![20]), (2, 1, 1, 3, vec![50])]); // LOD 9 draws LOD 2
    assert_eq!(counts(&p), (4, 1, 0)); // entity 40 names part 2 of a two-part mesh
}

#[test]
fn plan_draws_lod_0_for_every_row_without_a_list() {
    let w = lod_world();
    let p = plan_draw(&w, None, THREE_LODS, READY);
    assert!(p.groups.iter().all(|g| g.lod == 0));
    assert_eq!(p.groups.iter().map(|g| (g.part, g.material, g.rows.len())).collect::<Vec<_>>(), vec![(0, 1, 1), (0, 2, 1), (1, 1, 2)]);
}

#[test]
fn plan_orders_each_level_by_first_sight_not_by_value() {
    // Mesh 9 seen before mesh 1; within mesh 1, LOD 2 before LOD 0; within (1, 0), part 1 before part 0.
    let mut w = World::new(8);
    let mut b = batch(1);
    create(&mut b, 1, 10, 9, 1, 0);
    create(&mut b, 2, 20, 1, 3, 1);
    create(&mut b, 3, 30, 1, 2, 1);
    create(&mut b, 4, 40, 1, 1, 0);
    create(&mut b, 5, 50, 9, 2, 0);
    create(&mut b, 6, 60, 1, 1, 1);
    w.apply(&b).unwrap();
    let shapes: HashMap<u32, MeshShape> = [(9, MeshShape { lods: 1, parts: 1 }), (1, MeshShape { lods: 3, parts: 2 })].into_iter().collect();
    let p = plan_draw(&w, Some((&[1, 2, 3, 4, 5, 6], &[0, 2, 0, 0, 0, 0])), |id| shapes.get(&id).copied(), READY);
    assert_eq!(summary(&p), vec![(9, 0, 0, 1, 0, 1), (9, 0, 0, 2, 1, 1), (1, 2, 1, 3, 2, 1), (1, 0, 1, 2, 3, 1), (1, 0, 1, 1, 4, 1), (1, 0, 0, 1, 5, 1)]);
}

#[test]
fn pack_writes_each_group_with_its_materials_colour() {
    let w = lod_world();
    let p = plan_draw(&w, None, THREE_LODS, READY);
    let mut staging = vec![0u8; p.instances * INSTANCE_BYTES];
    assert_eq!(pack_instances(&w, &p, |m| [m as u8, 0, 0, 255], &mut staging), 4 * INSTANCE_BYTES);
    let entity = |k: usize| u32::from_le_bytes(staging[k * 72 + 64..k * 72 + 68].try_into().unwrap());
    assert_eq!((0..4).map(entity).collect::<Vec<_>>(), vec![10, 30, 20, 50]);
    assert_eq!(&staging[72 + 68..72 + 72], &[2, 0, 0, 255]);
    assert_eq!(f32::from_le_bytes(staging[72..76].try_into().unwrap()), 3.0); // handle 3's transform
    assert_eq!(pack_instances(&w, &p, |_| [0; 4], &mut [0u8; 8]), 0);
}

#[test]
fn a_frame_whose_instances_exceed_the_instance_buffer_limit_is_refused() {
    use poof_kernel::world::instance_bytes;
    assert_eq!(instance_bytes(100, 7200), Ok(7200));
    assert_eq!(instance_bytes(101, 7200).unwrap_err(), "the frame's 101 instances need 7272 bytes, over the instance buffer limit of 7200 bytes");
    // 256 MiB, the default max_buffer_size: about 3.7 million instances fit.
    let max = 256u64 << 20;
    assert!(instance_bytes(3_728_270, max).is_ok());
    assert!(instance_bytes(3_728_271, max).is_err());
    assert!(instance_bytes(usize::MAX, u64::MAX - 1).is_err()); // saturates, never wraps
}

#[test]
fn the_instance_capacity_never_wraps_and_never_exceeds_the_limit() {
    use poof_kernel::world::instance_capacity;
    assert_eq!(instance_capacity(0, 1 << 20), Some(64));
    assert_eq!(instance_capacity(65, 1 << 20), Some(128));
    // The power of two would exceed the limit: exactly n.
    assert_eq!(instance_capacity(100, 72 * 100), Some(100));
    assert_eq!(instance_capacity(101, 72 * 100), None);
    let max = 256u64 << 20;
    assert_eq!(instance_capacity(3_000_000, max), Some(3_000_000)); // 2^22 * 72 is over 256 MiB
    assert_eq!(instance_capacity(usize::MAX, u64::MAX), None); // next_power_of_two would wrap; n * 72 does not fit
    assert_eq!(instance_capacity(usize::MAX / 2 + 2, u64::MAX), None);
}
