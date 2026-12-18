//! Native tests of the kernel's decoders, world rules, resource rules and draw plan (no browser, no GPU).
//! The fixtures are the bytes the TypeScript encoders of `@pof-std/engine-render3d` write.

use poof_kernel::codec::{decode_frame, decode_resources, decode_world, DecodeError, ResourceCommand, WorldBatch};
use poof_kernel::world::{pack_instances, plan_draw, Ledger, World, INSTANCE_BYTES};

const WORLD: &[u8] = include_bytes!("../../../packages/engine-render3d/test/fixtures/probe-world.bin");
const RESOURCES: &[u8] = include_bytes!("../../../packages/engine-render3d/test/fixtures/probe-resources.bin");
const FRAME: &[u8] = include_bytes!("../../../packages/engine-render3d/test/fixtures/probe-frame.bin");

#[test]
fn decodes_the_typescript_fixtures() {
    let w = decode_world(WORLD).unwrap();
    assert_eq!(w.revision, 1);
    assert_eq!(w.create_handles.len(), 104);
    assert_eq!(w.create_entity_ids[0], 101);
    assert_eq!(w.create_entity_ids[103], 1099);
    assert_eq!(w.create_transforms.len(), 104 * 16);
    assert!(w.transform_handles.is_empty() && w.destroy_handles.is_empty());

    let r = decode_resources(RESOURCES).unwrap();
    assert_eq!(r.seq, 1);
    assert_eq!(r.commands.len(), 5);
    match &r.commands[0] {
        ResourceCommand::CreateMesh { id, positions, indices } => {
            assert_eq!(*id, 1);
            assert_eq!(positions.len(), 12);
            assert_eq!(indices, &vec![0, 1, 2, 0, 2, 3]);
        }
        other => panic!("expected createMesh, got {other:?}"),
    }
    assert!(matches!(r.commands[1], ResourceCommand::CreateMaterial { id: 1, color: [255, 0, 0, 255] }));

    let f = decode_frame(FRAME).unwrap();
    assert_eq!((f.width, f.height), (256, 256));
    assert!(f.reset_history);
    assert_eq!(f.draw.as_ref().map(|d| d.len()), Some(104));
}

#[test]
fn refuses_truncated_and_corrupt_buffers_without_panicking() {
    assert!(decode_world(&[1, 2, 3]).is_err());
    let mut b = WORLD.to_vec();
    b.truncate(b.len() - 4);
    assert_eq!(decode_world(&b).err(), Some(DecodeError::BadLength));
    let mut bad = WORLD.to_vec();
    bad[0] ^= 0xff;
    assert_eq!(decode_world(&bad).err(), Some(DecodeError::BadMagic));
    // Counts near u32::MAX must not overflow the size arithmetic.
    let mut huge = WORLD[..24].to_vec();
    huge[8..12].copy_from_slice(&u32::MAX.to_le_bytes());
    assert!(decode_world(&huge).is_err());

    // Every prefix of every fixture decodes or refuses; none panics.
    for fixture in [WORLD, RESOURCES, FRAME] {
        for n in 0..fixture.len() {
            let _ = decode_world(&fixture[..n]);
            let _ = decode_resources(&fixture[..n]);
            let _ = decode_frame(&fixture[..n]);
        }
    }
    let mut r = RESOURCES.to_vec();
    r[20..24].copy_from_slice(&u32::MAX.to_le_bytes()); // the mesh's vertex count
    assert_eq!(decode_resources(&r).err(), Some(DecodeError::Truncated));
    let mut f = FRAME.to_vec();
    f[156..160].copy_from_slice(&u32::MAX.to_le_bytes()); // the draw-list count
    assert_eq!(decode_frame(&f).err(), Some(DecodeError::Truncated));
}

fn batch(revision: u32) -> WorldBatch {
    WorldBatch { revision, ..WorldBatch::default() }
}

fn create(b: &mut WorldBatch, handle: u32, entity: u32, mesh: u32, material: u32) {
    b.create_handles.push(handle);
    b.create_entity_ids.push(entity);
    b.create_meshes.push(mesh);
    b.create_materials.push(material);
    b.create_bounds_radii.push(1.0);
    let mut t = [0.0f32; 16];
    t[0] = handle as f32;
    b.create_transforms.extend_from_slice(&t);
}

#[test]
fn world_refuses_a_revision_gap_and_stays_unchanged() {
    let mut w = World::new(8);
    let mut b = batch(2);
    create(&mut b, 1, 10, 1, 1);
    assert_eq!(w.apply(&b).unwrap_err().to_string(), "revision-gap:0");
    assert_eq!((w.revision(), w.count()), (0, 0));
    let mut b1 = batch(1);
    create(&mut b1, 1, 10, 1, 1);
    assert_eq!(w.apply(&b1).unwrap(), 1);
    assert_eq!(w.apply(&b1).unwrap_err().to_string(), "revision-gap:0");
    assert_eq!((w.revision(), w.count()), (1, 1));
}

#[test]
fn world_applies_destroys_then_creates_then_transforms() {
    let mut w = World::new(2);
    let mut b1 = batch(1);
    create(&mut b1, 1, 10, 1, 1);
    create(&mut b1, 2, 20, 1, 1);
    w.apply(&b1).unwrap();
    // Full: destroying 1 makes room for 3 in the same batch, and 3 may be transformed in it.
    let mut b2 = batch(2);
    b2.destroy_handles.push(1);
    create(&mut b2, 3, 30, 1, 1);
    b2.transform_handles.push(3);
    b2.transform_transforms.extend_from_slice(&[7.0; 16]);
    assert_eq!(w.apply(&b2).unwrap(), 2);
    assert_eq!(w.count(), 2);
    let rows: Vec<u32> = (0..w.count()).map(|r| w.handles()[r]).collect();
    assert_eq!(rows, vec![2, 3]);
    assert_eq!(w.transform(1)[0], 7.0);
    assert_eq!(w.entity_ids()[0], 20);
}

#[test]
fn world_refusals_name_their_section_index_and_change_nothing() {
    let mut w = World::new(3);
    let mut b1 = batch(1);
    create(&mut b1, 1, 10, 1, 1);
    create(&mut b1, 2, 20, 1, 1);
    w.apply(&b1).unwrap();

    let mut dup = batch(2);
    dup.destroy_handles.push(1);
    create(&mut dup, 5, 50, 1, 1);
    create(&mut dup, 1, 11, 1, 1);
    assert_eq!(w.apply(&dup).unwrap_err().to_string(), "duplicate-handle:1");

    let mut live_dup = batch(2);
    create(&mut live_dup, 2, 21, 1, 1);
    assert_eq!(w.apply(&live_dup).unwrap_err().to_string(), "duplicate-handle:0");

    let mut stale_t = batch(2);
    stale_t.destroy_handles.push(2);
    stale_t.transform_handles.extend_from_slice(&[1, 2]);
    stale_t.transform_transforms.extend_from_slice(&[0.0; 32]);
    assert_eq!(w.apply(&stale_t).unwrap_err().to_string(), "stale-handle:1");

    let mut zero = batch(2);
    create(&mut zero, 0, 1, 1, 1);
    assert_eq!(w.apply(&zero).unwrap_err().to_string(), "stale-handle:0");

    let mut stale_d = batch(2);
    stale_d.destroy_handles.extend_from_slice(&[1, 9]);
    assert_eq!(w.apply(&stale_d).unwrap_err().to_string(), "stale-handle:1");

    let mut cap = batch(2);
    create(&mut cap, 3, 30, 1, 1);
    create(&mut cap, 4, 40, 1, 1);
    assert_eq!(w.apply(&cap).unwrap_err().to_string(), "capacity:1");

    assert_eq!((w.revision(), w.count()), (1, 2));
    assert_eq!(&w.handles()[..2], &[1, 2]);
    assert_eq!(w.entity_ids()[0], 10);
}

#[test]
fn ledger_checks_seq_and_releases_against_held_ids() {
    let mut l = Ledger::new();
    let held_mesh = [1u32];
    let held_mat: [u32; 0] = [];
    let r = decode_resources(RESOURCES).unwrap();
    let mut gap = r.clone();
    gap.seq = 2;
    assert_eq!(l.check(&gap, &held_mesh, &held_mat).unwrap_err().0, "seq-gap");
    assert!(l.check(&r, &held_mesh, &held_mat).is_ok());
    let mut rel = r.clone();
    rel.commands.push(ResourceCommand::Release { mesh: false, id: 9 });
    assert_eq!(l.check(&rel, &held_mesh, &held_mat).unwrap_err().0, "unknown-id");
    // A release of an id created earlier in the same batch is accepted.
    let mut ok = r.clone();
    ok.commands.push(ResourceCommand::Release { mesh: false, id: 4 });
    assert!(l.check(&ok, &held_mesh, &held_mat).is_ok());
    l.commit(&r);
    assert_eq!(l.seq(), 1);
}

#[test]
fn draw_plan_follows_the_shared_rules() {
    let mut w = World::new(8);
    let mut b = batch(1);
    create(&mut b, 1, 10, 1, 1); // drawn
    create(&mut b, 2, 20, 1, 2); // drawn, second group
    create(&mut b, 3, 30, 9, 1); // mesh absent: skipped
    create(&mut b, 4, 40, 1, 1); // drawn, first group
    create(&mut b, 5, 50, 1, 7); // material absent: skipped
    w.apply(&b).unwrap();
    let has_mesh = |m: u32| m == 1;
    let color_of = |m: u32| match m {
        1 => Some([255, 0, 0, 255]),
        2 => Some([0, 255, 0, 255]),
        _ => None,
    };
    let all = plan_draw(&w, None, has_mesh, color_of);
    assert_eq!((all.instances, all.skipped, all.groups.len()), (3, 2, 2));
    assert_eq!(all.groups[0].rows, vec![0, 3]);
    assert_eq!((all.groups[1].first, all.groups[1].material), (2, 2));

    // A locked list: exactly its live handles; 99 is not live, ignored and not counted.
    let list = [4u32, 99, 3];
    let locked = plan_draw(&w, Some(&list), has_mesh, color_of);
    assert_eq!((locked.instances, locked.skipped, locked.groups.len()), (1, 1, 1));
    assert_eq!(locked.groups[0].rows, vec![3]);

    let mut staging = vec![0u8; all.instances * INSTANCE_BYTES];
    assert_eq!(pack_instances(&w, &all, &mut staging), 3 * INSTANCE_BYTES);
    assert_eq!(u32::from_le_bytes([staging[64], staging[65], staging[66], staging[67]]), 10);
    assert_eq!(&staging[68..72], &[255, 0, 0, 255]);
    assert_eq!(u32::from_le_bytes([staging[72 + 64], staging[72 + 65], staging[72 + 66], staging[72 + 67]]), 40);
}

#[test]
fn each_layout_fails_closed_on_meaning_with_its_own_reason() {
    let mut reserved = WORLD.to_vec();
    reserved[20..24].copy_from_slice(&1u32.to_le_bytes());
    assert_eq!(decode_world(&reserved).err(), Some(DecodeError::BadReserved));

    for bit in [4u32, 8, 0x8000_0000] {
        let mut f = FRAME.to_vec();
        let flags = u32::from_le_bytes([f[16], f[17], f[18], f[19]]) | bit;
        f[16..20].copy_from_slice(&flags.to_le_bytes());
        assert_eq!(decode_frame(&f).err(), Some(DecodeError::BadFlags));
    }

    // One release command: header (magic, seq 1, count 1), then op, id, kind.
    let release = |op: u32, kind: u32| -> Vec<u8> {
        [0x3153_5250u32, 1, 1, op, 7, kind].iter().flat_map(|v| v.to_le_bytes()).collect()
    };
    assert!(decode_resources(&release(3, 1)).is_ok());
    assert_eq!(decode_resources(&release(9, 1)).err(), Some(DecodeError::BadOp));
    assert_eq!(decode_resources(&release(3, 3)).err(), Some(DecodeError::BadKind));
    let names: Vec<String> = [DecodeError::BadReserved, DecodeError::BadFlags, DecodeError::BadOp, DecodeError::BadKind]
        .iter()
        .map(|e| e.to_string())
        .collect();
    assert_eq!(names, vec!["bad-reserved", "bad-flags", "bad-op", "bad-kind"]);
}

#[test]
fn ledger_refuses_rule_breaking_commands_with_failed_and_the_typescript_wording() {
    let l = Ledger::new();
    let mesh = |positions: usize, indices: Vec<u32>| ResourceCommand::CreateMesh { id: 2, positions: vec![0.0; positions], indices };
    let check = |commands: Vec<ResourceCommand>| {
        l.check(&poof_kernel::codec::ResourceBatch { seq: 1, commands }, &[], &[]).map_err(|(r, d)| format!("{r}: {d}"))
    };
    assert_eq!(check(vec![mesh(0, vec![])]).unwrap_err(), "failed: command 0: positions must be a non-empty multiple of 3");
    assert_eq!(check(vec![mesh(8, vec![0, 1, 2])]).unwrap_err(), "failed: command 0: positions must be a non-empty multiple of 3");
    assert_eq!(check(vec![mesh(9, vec![0, 1])]).unwrap_err(), "failed: command 0: indices must be a multiple of 3");
    assert_eq!(
        check(vec![ResourceCommand::CreateMaterial { id: 1, color: [1, 2, 3, 4] }, mesh(9, vec![0, 1, 3])]).unwrap_err(),
        "failed: command 1: index 3 at 2 is not below the vertex count 3"
    );
    assert_eq!(check(vec![mesh(9, vec![0, 1, u32::MAX])]).unwrap_err(), "failed: command 0: index 4294967295 at 2 is not below the vertex count 3");
    assert!(check(vec![mesh(9, vec![])]).is_ok());
    // The first broken rule in command order wins.
    assert!(check(vec![ResourceCommand::Release { mesh: true, id: 5 }, mesh(0, vec![])]).unwrap_err().starts_with("unknown-id"));
    assert_eq!(l.seq(), 0);
}

#[test]
fn world_refuses_malformed_and_the_three_boundary_cases_and_changes_nothing() {
    let mut w = World::new(4);
    let mut b1 = batch(1);
    create(&mut b1, 1, 10, 1, 1);
    create(&mut b1, 2, 20, 1, 1);
    w.apply(&b1).unwrap();

    let mut short = batch(2);
    create(&mut short, 3, 30, 1, 1);
    short.create_meshes.clear();
    assert_eq!(w.apply(&short).unwrap_err().to_string(), "malformed:0");
    let mut gap_and_short = batch(9);
    gap_and_short.transform_handles.push(1);
    assert_eq!(w.apply(&gap_and_short).unwrap_err().to_string(), "malformed:0");

    let mut zero = batch(2);
    create(&mut zero, 3, 30, 1, 1);
    create(&mut zero, 0, 1, 1, 1);
    assert_eq!(w.apply(&zero).unwrap_err().to_string(), "stale-handle:1");

    let mut twice = batch(2);
    twice.destroy_handles.extend_from_slice(&[1, 1]);
    assert_eq!(w.apply(&twice).unwrap_err().to_string(), "stale-handle:1");

    let mut dup = batch(2);
    create(&mut dup, 3, 30, 1, 1);
    create(&mut dup, 3, 31, 1, 1);
    assert_eq!(w.apply(&dup).unwrap_err().to_string(), "duplicate-handle:1");

    assert_eq!((w.revision(), w.count()), (1, 2));
    assert_eq!(&w.handles()[..2], &[1, 2]);
}
