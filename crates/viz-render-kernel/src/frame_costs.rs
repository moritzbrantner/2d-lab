//! Counts what a frame costs the custom paths without a GPU: the same geometry builders and draw
//! rules as the browser renderers, minus the device.

use wasm_bindgen::prelude::*;

use crate::{
    PolygonFrame, build_coverage_polygons, build_local_convex_polygon_vertices,
    retained::{FRAME_UNIFORM_BYTES, VERTEX_FLOATS, check_visibility, is_drawn},
};

/// One immediate frame, in the order of `WgpuPolygonRenderer.render`'s metrics: three timings
/// (always 0 here), then vertices, uploaded bytes and draw calls.
#[wasm_bindgen(js_name = countPolygonFrame)]
#[allow(clippy::too_many_arguments)]
pub fn count_polygon_frame(
    points: &[f32],
    spans: &[u32],
    verbs: &[u32],
    verb_spans: &[u32],
    transforms: &[f32],
    fill_colors: &[f32],
    stroke_colors: &[f32],
    stroke_widths: &[f32],
    miter_limits: &[f32],
    flags: &[u32],
    width: u32,
    height: u32,
) -> Result<Vec<f64>, String> {
    let geometry = build_coverage_polygons(
        &PolygonFrame {
            points,
            spans,
            verbs,
            verb_spans,
            transforms,
            fill_colors,
            stroke_colors,
            stroke_widths,
            miter_limits,
            flags,
        },
        width,
        height,
    )?;
    let vertices = geometry.vertex_count();
    let draw_calls = f64::from(u8::from(vertices > 0));
    Ok(vec![
        0.0,
        0.0,
        0.0,
        vertices as f64,
        geometry.upload_bytes() as f64,
        draw_calls,
    ])
}

/// Stands in for `RetainedWgpuPolygonRenderer`: the same calls and the same metrics, with 0 for
/// every timing.
#[wasm_bindgen]
#[derive(Default)]
pub struct RetainedFrameCounter {
    vertex_counts: Vec<u32>,
}

#[wasm_bindgen]
impl RetainedFrameCounter {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self::default()
    }

    #[wasm_bindgen(js_name = uploadGeometryChunk)]
    pub fn upload_geometry_chunk(
        &mut self,
        chunk_index: u32,
        points: &[f32],
        spans: &[u32],
        colors: &[f32],
    ) -> Result<Vec<f64>, String> {
        let vertices = build_local_convex_polygon_vertices(points, spans, colors)?;
        let count = (vertices.len() / VERTEX_FLOATS) as u32;
        let chunk_index = chunk_index as usize;
        if self.vertex_counts.len() <= chunk_index {
            self.vertex_counts.resize(chunk_index + 1, 0);
        }
        self.vertex_counts[chunk_index] = count;
        Ok(vec![
            0.0,
            0.0,
            f64::from(count),
            size_of_val(&vertices[..]) as f64,
        ])
    }

    #[wasm_bindgen(js_name = truncateGeometryChunks)]
    pub fn truncate_geometry_chunks(&mut self, chunk_count: u32) {
        self.vertex_counts.truncate(chunk_count as usize);
    }

    pub fn render(
        &self,
        _transform: &[f32],
        _background: &[f32],
        visible_chunks: &[u32],
        _width: u32,
        _height: u32,
    ) -> Result<Vec<f64>, String> {
        check_visibility(self.vertex_counts.len(), visible_chunks)?;
        let draw_calls = self
            .vertex_counts
            .iter()
            .zip(visible_chunks)
            .filter(|(count, visible)| is_drawn(**count, **visible))
            .count();
        let vertices: u64 = self.vertex_counts.iter().copied().map(u64::from).sum();
        Ok(vec![
            0.0,
            0.0,
            draw_calls as f64,
            FRAME_UNIFORM_BYTES as f64,
            vertices as f64,
        ])
    }
}
