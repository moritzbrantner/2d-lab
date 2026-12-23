//! Random paths, checked against winding numbers and distances computed here from the path itself.
//! Nothing is rasterized: a sample point is painted once for every convex piece that holds it.

use proptest::{prelude::*, test_runner::RngSeed};
use viz_render_kernel::{
    CoveragePolygons, FLAG_CLOSED, FLAG_EVEN_ODD, FLAG_FILL, FLAG_STROKE, PolygonFrame, VERB_CUBIC,
    VERB_LINE, build_coverage_polygons,
    stroke::{CAP_ROUND, CAP_SHIFT, JOIN_ROUND, JOIN_SHIFT},
};

type Point = (f64, f64);

const SIZE: f64 = 128.0;
/// Closer to an outline than this, pixels are blended and curves are only approximated.
const EDGE: f64 = 1.0;

#[derive(Clone, Debug)]
struct Shape {
    start: Point,
    /// Line ends, or two control points and the end.
    segments: Vec<Vec<Point>>,
    transform: [f64; 6],
}

fn point() -> impl Strategy<Value = Point> {
    (4u32..124, 4u32..124).prop_map(|(x, y)| (f64::from(x), f64::from(y)))
}

fn shape(curves: bool) -> impl Strategy<Value = Shape> {
    let line = prop::collection::vec(point(), 1);
    let curve = prop::collection::vec(point(), 3);
    let segment = prop_oneof![2 => line, u32::from(curves) => curve];
    let turn = (0..360i32, 60..130i32, 60..130i32, -30..30i32);
    (point(), prop::collection::vec(segment, 2..9), turn).prop_map(
        |(start, segments, (degrees, sx, sy, skew))| {
            // Turned, stretched and skewed about the centre of the picture.
            let (sin, cos) = f64::from(degrees).to_radians().sin_cos();
            let (sx, sy, skew) = (
                f64::from(sx) / 100.0,
                f64::from(sy) / 100.0,
                f64::from(skew) / 100.0,
            );
            let [a, b, c, d] = [
                cos * sx,
                sin * sx,
                cos * skew - sin * sy,
                sin * skew + cos * sy,
            ];
            let middle = SIZE / 2.0;
            Shape {
                start,
                segments,
                transform: [
                    a,
                    b,
                    c,
                    d,
                    middle - (a + c) * middle,
                    middle - (b + d) * middle,
                ],
            }
        },
    )
}

/// The outline in local space, with every curve cut into short lines.
fn outline(shape: &Shape, closed: bool) -> Vec<Point> {
    let mut points = vec![shape.start];
    for segment in &shape.segments {
        let from = *points.last().unwrap();
        if let [first, second, end] = segment[..] {
            points.extend((1..=64).map(|step| {
                let t = f64::from(step) / 64.0;
                let u = 1.0 - t;
                let blend = |p0: f64, p1: f64, p2: f64, p3: f64| {
                    u * u * u * p0 + 3.0 * u * u * t * p1 + 3.0 * u * t * t * p2 + t * t * t * p3
                };
                (
                    blend(from.0, first.0, second.0, end.0),
                    blend(from.1, first.1, second.1, end.1),
                )
            }));
        } else {
            points.push(segment[0]);
        }
    }
    if closed {
        points.push(shape.start);
    }
    points
}

fn apply([a, b, c, d, e, f]: [f64; 6], (x, y): Point) -> Point {
    (a * x + c * y + e, b * x + d * y + f)
}

fn distance(p: Point, line: &[Point]) -> f64 {
    line.windows(2)
        .map(|ends| {
            let (a, b) = (ends[0], ends[1]);
            let (dx, dy) = (b.0 - a.0, b.1 - a.1);
            let length = dx * dx + dy * dy;
            let t = if length == 0.0 {
                0.0
            } else {
                (((p.0 - a.0) * dx + (p.1 - a.1) * dy) / length).clamp(0.0, 1.0)
            };
            (p.0 - a.0 - t * dx).hypot(p.1 - a.1 - t * dy)
        })
        .fold(f64::INFINITY, f64::min)
}

/// Signed crossings of the ray from `p` towards +x.
fn winding(p: Point, ring: &[Point]) -> i32 {
    ring.windows(2)
        .map(|ends| {
            let (a, b) = (ends[0], ends[1]);
            if (a.1 <= p.1) == (b.1 <= p.1) {
                return 0;
            }
            let x = a.0 + (p.1 - a.1) / (b.1 - a.1) * (b.0 - a.0);
            if x <= p.0 {
                0
            } else if b.1 > a.1 {
                1
            } else {
                -1
            }
        })
        .sum()
}

fn draw(shape: &Shape, flags: u32, width: f32, alpha: f32) -> CoveragePolygons {
    let mut points = vec![shape.start.0 as f32, shape.start.1 as f32];
    let mut verbs = Vec::new();
    for segment in &shape.segments {
        verbs.push(if segment.len() == 1 {
            VERB_LINE
        } else {
            VERB_CUBIC
        });
        points.extend(segment.iter().flat_map(|p| [p.0 as f32, p.1 as f32]));
    }
    let color = [0.2, 0.4, 0.6, alpha];
    build_coverage_polygons(
        &PolygonFrame {
            points: &points,
            spans: &[0, points.len() as u32],
            verbs: &verbs,
            verb_spans: &[0, verbs.len() as u32],
            transforms: &shape.transform.map(|value| value as f32),
            fill_colors: &color,
            stroke_colors: &color,
            stroke_widths: &[width],
            miter_limits: &[10.0],
            flags: &[flags],
        },
        SIZE as u32,
        SIZE as u32,
    )
    .expect("the path is drawable")
}

/// How many pieces hold `p`.
fn times_painted(geometry: &CoveragePolygons, p: Point) -> usize {
    let mut pieces: Vec<(usize, usize)> = geometry
        .vertices
        .chunks(8)
        .map(|vertex| (vertex[6] as usize, vertex[7] as usize))
        .collect();
    pieces.dedup();
    pieces
        .iter()
        .filter(|&&(first, count)| {
            geometry.edges[first * 4..(first + count) * 4]
                .chunks(4)
                .filter(|edge| edge[3] != 2.0)
                .all(|edge| {
                    f64::from(edge[0]) * p.0 + f64::from(edge[1]) * p.1 + f64::from(edge[2]) > 0.0
                })
        })
        .count()
}

/// Sample points off every whole and half pixel, so none lies exactly between two pieces.
fn samples() -> impl Iterator<Item = Point> {
    (0..20).flat_map(|row| {
        (0..20).map(move |column| {
            (
                f64::from(column).mul_add(6.413, 2.137),
                f64::from(row).mul_add(6.371, 1.913),
            )
        })
    })
}

fn config() -> ProptestConfig {
    ProptestConfig {
        cases: 512,
        rng_seed: RngSeed::Fixed(20_261_223),
        ..ProptestConfig::default()
    }
}

proptest! {
    #![proptest_config(config())]

    #[test]
    fn a_fill_paints_every_point_its_rule_selects_exactly_once(
        shape in shape(true),
        even_odd in any::<bool>(),
    ) {
        let rule = if even_odd { FLAG_EVEN_ODD } else { 0 };
        let geometry = draw(&shape, FLAG_CLOSED | FLAG_FILL | rule, 1.0, 0.5);
        let ring: Vec<Point> =
            outline(&shape, true).into_iter().map(|p| apply(shape.transform, p)).collect();
        for p in samples().filter(|p| distance(*p, &ring) > EDGE) {
            let turns = winding(p, &ring);
            let inside = if even_odd { turns % 2 != 0 } else { turns != 0 };
            prop_assert_eq!(times_painted(&geometry, p), usize::from(inside), "at {:?}", p);
        }
    }

    #[test]
    fn a_round_translucent_stroke_paints_every_point_within_half_its_width_once(
        shape in shape(true),
        closed in any::<bool>(),
        width in 2u32..24,
    ) {
        let style = (CAP_ROUND << CAP_SHIFT) | (JOIN_ROUND << JOIN_SHIFT);
        let flags = FLAG_STROKE | style | if closed { FLAG_CLOSED } else { 0 };
        let geometry = draw(&shape, flags, width as f32, 0.5);
        let line = outline(&shape, closed);
        let half = f64::from(width) / 2.0;
        // The pen is round in local space, so distances are measured there.
        let [a, b, c, d, e, f] = shape.transform;
        let determinant = a * d - b * c;
        let shrink = determinant.abs() / a.hypot(b).max(c.hypot(d)).max(1.0) / 1.5;
        for p in samples() {
            let (x, y) = (p.0 - e, p.1 - f);
            let local = ((d * x - c * y) / determinant, (a * y - b * x) / determinant);
            let gap = distance(local, &line) - half;
            if gap.abs() * shrink > EDGE {
                prop_assert_eq!(times_painted(&geometry, p), usize::from(gap < 0.0), "at {:?}", p);
            }
        }
    }
}
