//! Stroke corners that lyon joins wrongly, drawn separately.
//!
//! At a corner lyon ends the inner side where the two offset edges meet. When one of the edges is
//! shorter than the distance to that point, the point lies past the edge's far end, and unless
//! another part of the stroke covers it, lyon's triangles stick out. (lyon joins the corner another
//! way when both edges are too short.) The path is cut at such corners: lyon strokes the runs
//! between them, and the outer side of each corner is added as its own polygon. The parts overlap,
//! so the caller unites them.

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
    /// The curve continues behind this piece.
    in_curve: bool,
}

impl Piece {
    fn square_distance_to(&self, point: Point) -> f32 {
        let along = (point - self.from).dot(self.along).clamp(0.0, self.length);
        (point - (self.from + self.along * along)).square_length()
    }
}

pub(crate) struct Corner {
    at: Point,
    arriving: Vector,
    leaving: Vector,
    in_curve: bool,
}

/// A path cut at the corners lyon cannot join. Only the ends of an open path keep its caps.
pub(crate) struct Cut {
    pub runs: Vec<Path>,
    pub corners: Vec<Corner>,
    pub open: bool,
}

/// Cuts the single subpath `path`, or returns `None` when lyon can join every corner.
pub(crate) fn cut(path: &Path, half_width: f32, tolerance: f32) -> Option<Cut> {
    let (pieces, open) = flatten(path, tolerance);
    let count = pieces.len();

    // `after[i]` is the corner behind piece `i`, when the path has to be cut there.
    let mut after: Vec<Option<Corner>> = pieces
        .iter()
        .enumerate()
        .map(|(index, piece)| {
            if open && index + 1 == count {
                return None;
            }
            let next = &pieces[(index + 1) % count];
            // The offset edges meet this far before the corner: half the width times
            // tan(turn / 2), which is sin / (1 + cos).
            let sine = piece.along.cross(next.along);
            let meet = half_width * sine.abs() / (1.0 + piece.along.dot(next.along));
            let inner = piece.to + (next.along - piece.along) * (half_width / sine.abs());
            // lyon's triangles reach from there across the short edge's far end to its other side.
            let (short, end) = match (meet > piece.length, meet > next.length) {
                (true, false) => (piece, piece.from),
                (false, true) => (next, next.to),
                _ => return None,
            };
            let normal = Vector::new(-short.along.y, short.along.x);
            let side = normal.dot(inner - piece.to).signum();
            let across = end - normal * (side * half_width);
            let reach = (half_width + tolerance) * (half_width + tolerance);
            let covered = [0.0, 0.25, 0.5, 0.75].iter().all(|share| {
                let point = inner.lerp(across, *share);
                pieces
                    .iter()
                    .any(|piece| piece.square_distance_to(point) <= reach)
            });
            if covered {
                return None;
            }
            Some(Corner {
                at: piece.to,
                arriving: piece.along,
                leaving: next.along,
                in_curve: piece.in_curve,
            })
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
    let mut add = |from: Point, to: Point, in_curve: bool| {
        let step = to - from;
        let length = step.length();
        if length > 0.0 {
            pieces.push(Piece {
                from,
                to,
                along: step / length,
                length,
                in_curve,
            });
        }
    };
    for event in path {
        match event {
            Event::Line { from, to } => add(from, to, false),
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
                    add(piece.from, piece.to, piece.to != to);
                });
            }
            Event::End {
                last,
                first,
                close: true,
            } => {
                add(last, first, false);
                open = false;
            }
            _ => {}
        }
    }
    (pieces, open)
}

impl Corner {
    /// The outer side of the join as a polygon around the corner, with Canvas's miter limit.
    pub(crate) fn outside(&self, style: &StrokeStyle, tolerance: f32) -> Vec<Point> {
        let half_width = style.width * 0.5;
        let turn = self
            .arriving
            .cross(self.leaving)
            .atan2(self.arriving.dot(self.leaving));
        let side = if turn > 0.0 { -half_width } else { half_width };
        let normal = |tangent: Vector| Vector::new(-tangent.y, tangent.x) * side;
        let (from, to) = (normal(self.arriving), normal(self.leaving));
        let mut points = vec![self.at, self.at + from];
        // A curve has no corners of its own, only its flattened pieces do.
        match if self.in_curve {
            Join::Round
        } else {
            style.join
        } {
            Join::Bevel => {}
            Join::Miter => {
                let half_turn = (turn * 0.5).cos();
                if half_turn * style.miter_limit >= 1.0 {
                    points.push(self.at + (from + to) / (1.0 + turn.cos()));
                }
            }
            Join::Round => {
                let step = 2.0 * (1.0 - (tolerance / half_width).min(1.0)).acos();
                let steps = (turn.abs() / step).ceil().max(1.0);
                points.extend((1..steps as u32).map(|index| {
                    let (sin, cos) = (turn * index as f32 / steps).sin_cos();
                    self.at + Vector::new(from.x * cos - from.y * sin, from.x * sin + from.y * cos)
                }));
            }
        }
        points.push(self.at + to);
        points
    }
}
