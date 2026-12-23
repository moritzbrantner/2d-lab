//! What a retained frame draws, shared by the browser renderer (`retained_webgpu.rs`) and the
//! GPU-free counter (`frame_costs.rs`).

/// Floats per retained vertex: local x/y, then sRGB RGBA (straight alpha).
pub const VERTEX_FLOATS: usize = 6;
/// Bytes every retained frame uploads: the shared transform and the viewport size.
pub const FRAME_UNIFORM_BYTES: u64 = 32;

/// The visibility flags must name every resident chunk with 0 or 1.
pub fn check_visibility(chunk_count: usize, visible: &[u32]) -> Result<(), String> {
    if visible.len() != chunk_count || visible.iter().any(|flag| *flag > 1) {
        return Err("retained visibility must contain one 0/1 flag per geometry chunk".into());
    }
    Ok(())
}

/// Whether a resident chunk gets a draw call this frame.
pub fn is_drawn(vertex_count: u32, visible: u32) -> bool {
    vertex_count > 0 && visible != 0
}
