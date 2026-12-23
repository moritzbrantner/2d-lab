//! Stroke corners that lyon joins wrongly, drawn separately.
//!
//! At a corner lyon ends the inner side where the two offset edges meet. When one of the edges is
//! shorter than the distance to that point, the point lies past the edge's far end and lyon's
//! triangles stick out of the stroke. A tight turn inside a curve gets a spike instead of a round
//! end, and a miter beside a curve follows the curve's first straight piece instead of its true
//! direction. The path is cut at such corners: lyon strokes the runs between them, and the outer side of
//! each corner is added as its own polygon. The parts overlap, so the caller unites them.

use lyon_tessellation::{
    geom::CubicBezierSegment,
    math::{Point, Vector},
    path::{Event, Path},
};

use crate::stroke::{Join, StrokeStyle};

/// One straight piece of the flattened path.
struct Piece {
    from: Point,
    to: Point,
    /// Unit direction of travel.
    along: Vector,
    length: f32,
    /// The path's own direction at both ends, which differs where a curve starts or stops.
    tangents: [Vector; 2],
    /// The curve continues behind this piece.
    in_curve: bool,
}

pub(crate) struct Corner {
    at: Point,
    /// Directions of the two straight pieces that meet here.
    pieces: [Vector; 2],
    /// Directions of the path itself.
    tangents: [Vector; 2],
    in_curve: bool,
}

/// A path cut at the corners lyon cannot join. Only the ends of an open path keep its caps.
pub(crate) struct Cut {
    pub runs: Vec<Path>,
    pub corners: Vec<Corner>,
    pub open: bool,
}

/// Cuts the single subpath `path`, or returns `None` when lyon can join every corner.
pub(crate) fn cut(path: &Path, style: &StrokeStyle, tolerance: f32) -> Option<Cut> {
    let (pieces, open) = flatten(path, tolerance);
    let count = pieces.len();
    let half_width = style.width * 0.5;

    // `after[i]` is the corner behind piece `i`, when the path has to be cut there.
    let mut after: Vec<Option<Corner>> = pieces
        .iter()
        .enumerate()
        .map(|(index, piece)| {
            if open && index + 1 == count {
                return None;
            }
            let next = &pieces[(index + 1) % count];
            let corner = Corner {
                at: piece.to,
                pieces: [piece.along, next.along],
                tangents: [piece.tangents[1], next.tangents[0]],
                in_curve: piece.in_curve,
            };
            // The offset edges meet this far before the corner: half the width times
            // tan(turn / 2), which is sin / (1 + cos). A path that turns right back has 0 / 0 here.
            let sine = piece.along.cross(next.along).abs();
            let opening = 1.0 + piece.along.dot(next.along);
            let too_short = half_width * sine >= piece.length.min(next.length) * opening;
            let wrong_tip = if corner.in_curve {
                // lyon joins a curve's own pieces with the tip of a miter, which reaches past
                // the curve by the width times 1 / cos(turn / 2) - 1.
                half_width * ((2.0 / opening).sqrt() - 1.0) > tolerance
            } else if style.join == Join::Miter && corner.pieces != corner.tangents {
                match [corner.pieces, corner.tangents].map(|along| miter(along, style)) {
                    [Some(lyon), Some(own)] => (lyon - own).length() > tolerance,
                    [lyon, own] => lyon != own,
                }
            } else {
                false
            };
            (too_short || wrong_tip).then_some(corner)
        })
        .collect();
    let last_cut = after.iter().rposition(Option::is_some)?;

    // A closed path starts behind its last cut, so every run ends at a cut.
    let start = if open { 0 } else { last_cut + 1 };
    let mut runs = Vec::new();
    let mut corners = Vec::new();
    let mut builder = Path::builder();
    let mut drawing = false;
    for offset in 0..count {
        let index = (start + offset) % count;
        if !drawing {
            builder.begin(pieces[index].from);
            drawing = true;
        }
        builder.line_to(pieces[index].to);
        let corner = after[index].take();
        if corner.is_some() || offset + 1 == count {
            builder.end(false);
            runs.push(std::mem::replace(&mut builder, Path::builder()).build());
            drawing = false;
        }
        corners.extend(corner);
    }
    Some(Cut {
        runs,
        corners,
        open,
    })
}

/// The pieces of the path without empty ones, and whether it is open.
fn flatten(path: &Path, tolerance: f32) -> (Vec<Piece>, bool) {
    let mut pieces = Vec::new();
    let mut open = true;
    let mut add = |from: Point, to: Point, curve: Option<&CubicBezierSegment<f32>>| {
        let step = to - from;
        let length = step.length();
        if length > 0.0 {
            let along = step / length;
            pieces.push(Piece {
                from,
                to,
                along,
                length,
                tangents: [
                    curve
                        .filter(|curve| curve.from == from)
                        .and_then(|c| direction(c.from, [c.ctrl1, c.ctrl2, c.to]))
                        .unwrap_or(along),
                    curve
                        .filter(|curve| curve.to == to)
                        .and_then(|c| direction(c.to, [c.ctrl2, c.ctrl1, c.from]))
                        .map_or(along, |back| -back),
                ],
                in_curve: curve.is_some_and(|curve| curve.to != to),
            });
        }
    };
    for event in path {
        match event {
            Event::Line { from, to } => add(from, to, None),
            Event::Cubic {
                from,
                ctrl1,
                ctrl2,
                to,
            } => {
                let curve = CubicBezierSegment {
                    from,
                    ctrl1,
                    ctrl2,
                    to,
                };
                curve.for_each_flattened(tolerance, &mut |piece| {
                    add(piece.from, piece.to, Some(&curve));
                });
            }
            Event::End {
                last,
                first,
                close: true,
            } => {
                add(last, first, None);
                open = false;
            }
            _ => {}
        }
    }
    (pieces, open)
}

/// Unit vector to the first of `towards` that is not `from` itself.
fn direction(from: Point, towards: [Point; 3]) -> Option<Vector> {
    towards
        .into_iter()
        .find(|point| *point != from)
        .map(|point| (point - from).normalize())
}

/// The outer side of the stroke before and after a corner, relative to it, and the signed turn.
fn outer_normals([arriving, leaving]: [Vector; 2], half_width: f32) -> ([Vector; 2], f32) {
    let turn = arriving.cross(leaving).atan2(arriving.dot(leaving));
    let side = if turn > 0.0 { -half_width } else { half_width };
    let normal = |along: Vector| Vector::new(-along.y, along.x) * side;
    ([normal(arriving), normal(leaving)], turn)
}

/// The miter's tip relative to the corner, unless Canvas's limit cuts it off.
fn miter(directions: [Vector; 2], style: &StrokeStyle) -> Option<Vector> {
    let ([before, after], turn) = outer_normals(directions, style.width * 0.5);
    ((turn * 0.5).cos() * style.miter_limit >= 1.0).then(|| (before + after) / (1.0 + turn.cos()))
}

impl Corner {
    /// The outer side of the join as a polygon around the corner.
    pub(crate) fn outside(&self, style: &StrokeStyle, tolerance: f32) -> Vec<Point> {
        let half_width = style.width * 0.5;
        let ([before, after], turn) = outer_normals(self.tangents, half_width);
        // The runs beside the corner end square to their last straight piece.
        let ([run_before, run_after], _) = outer_normals(self.pieces, half_width);
        let mut points = vec![self.at, self.at + run_before, self.at + before];
        // A curve has no corners of its own, only its straight pieces do.
        match if self.in_curve {
            Join::Round
        } else {
            style.join
        } {
            Join::Bevel => {}
            Join::Miter => points.extend(miter(self.tangents, style).map(|tip| self.at + tip)),
            Join::Round => {
                let step = 2.0 * (1.0 - (tolerance / half_width).min(1.0)).acos();
                let steps = (turn.abs() / step).ceil().max(1.0);
                points.extend((1..steps as u32).map(|index| {
                    let (sin, cos) = (turn * index as f32 / steps).sin_cos();
                    self.at
                        + Vector::new(
                            before.x * cos - before.y * sin,
                            before.x * sin + before.y * cos,
                        )
                }));
            }
        }
        points.extend([self.at + after, self.at + run_after]);
        points
    }
}
