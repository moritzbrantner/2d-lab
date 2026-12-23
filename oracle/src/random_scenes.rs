//! Random scenes the custom path must draw as Skia does. Each command mixes lines and curves, any
//! fill rule, cap, join and width, translucent paint and a turned, stretched, skewed transform.

use proptest::{
    prelude::*,
    test_runner::{Config, RngSeed, TestCaseError, TestRunner},
};
use viz_render_kernel::{
    FLAG_CLOSED, FLAG_EVEN_ODD, FLAG_FILL, FLAG_STROKE, VERB_CUBIC, VERB_LINE,
    stroke::{CAP_SHIFT, JOIN_SHIFT},
};

use crate::{
    gpu::Gpu,
    scene::{CustomFrame, PackedFrame, Scene},
    skia,
};

const SIZE: u32 = 96;
/// Largest channel difference from every neighbouring Skia pixel, out of 255. Both sides round
/// edge coverage their own way, by up to about this much where thin parts meet.
const TOLERANCE: u8 = 40;
/// Pixels per command that may still differ, of 9,216. Corners of thin slivers do, because the
/// custom path multiplies the coverage of three or more edges in one pixel. The worst of 1,500
/// scenes with one command had 12.
const SLIVER_PIXELS: usize = 16;

#[derive(Clone, Debug)]
struct Command {
    /// Coordinates of the first point, then one or three points per verb.
    points: Vec<f32>,
    verbs: Vec<u32>,
    transform: [f32; 6],
    fill: [f32; 4],
    stroke: [f32; 4],
    width: f32,
    miter_limit: f32,
    flags: u32,
}

fn command() -> impl Strategy<Value = Command> {
    let point = || (4u8..92, 4u8..92).prop_map(|(x, y)| [f32::from(x), f32::from(y)]);
    let line = prop::collection::vec(point(), 1);
    let curve = prop::collection::vec(point(), 3);
    let color = || {
        (prop::array::uniform3(0u8..=255), 60u8..=255)
            .prop_map(|([r, g, b], a)| [r, g, b, a].map(|channel| f32::from(channel) / 255.0))
    };
    (
        (
            point(),
            prop::collection::vec(prop_oneof![2 => line, 1 => curve], 2..7),
        ),
        (0..360i16, 60..130u8, 60..130u8, -30..30i8),
        (color(), color()),
        (2u8..32, prop::sample::select(vec![2.0f32, 4.0, 10.0])),
        (0u32..3, 0u32..3, any::<bool>(), any::<bool>(), 1u32..4),
    )
        .prop_map(|((start, segments), turn, colors, stroke, style)| {
            let (degrees, sx, sy, skew) = turn;
            let (sin, cos) = f32::from(degrees).to_radians().sin_cos();
            let [sx, sy, skew] =
                [f32::from(sx), f32::from(sy), f32::from(skew)].map(|percent| percent / 100.0);
            let [a, b, c, d] = [
                cos * sx,
                sin * sx,
                cos * skew - sin * sy,
                sin * skew + cos * sy,
            ];
            let middle = SIZE as f32 / 2.0;
            let (cap, join, closed, even_odd, paint) = style;
            let flag = |on: bool, flag: u32| if on { flag } else { 0 };
            Command {
                verbs: segments
                    .iter()
                    .map(|points| {
                        if points.len() == 1 {
                            VERB_LINE
                        } else {
                            VERB_CUBIC
                        }
                    })
                    .collect(),
                points: start
                    .into_iter()
                    .chain(segments.into_iter().flatten().flatten())
                    .collect(),
                transform: [
                    a,
                    b,
                    c,
                    d,
                    middle - (a + c) * middle,
                    middle - (b + d) * middle,
                ],
                fill: colors.0,
                stroke: colors.1,
                width: f32::from(stroke.0) / 2.0,
                miter_limit: stroke.1,
                flags: (cap << CAP_SHIFT)
                    | (join << JOIN_SHIFT)
                    | flag(closed, FLAG_CLOSED)
                    | flag(even_odd, FLAG_EVEN_ODD)
                    | flag(paint & 1 != 0, FLAG_FILL)
                    | flag(paint & 2 != 0, FLAG_STROKE),
            }
        })
}

fn scene(commands: &[Command]) -> Scene {
    let mut frame = PackedFrame {
        points: Vec::new(),
        spans: Vec::new(),
        verbs: Vec::new(),
        verb_spans: Vec::new(),
        transforms: commands.iter().flat_map(|c| c.transform).collect(),
        fill_colors: commands.iter().flat_map(|c| c.fill).collect(),
        stroke_colors: commands.iter().flat_map(|c| c.stroke).collect(),
        stroke_widths: commands.iter().map(|c| c.width).collect(),
        miter_limits: commands.iter().map(|c| c.miter_limit).collect(),
        flags: commands.iter().map(|c| c.flags).collect(),
        background: vec![1.0; 4],
    };
    for command in commands {
        frame
            .spans
            .extend([frame.points.len() as u32, command.points.len() as u32]);
        frame.points.extend(&command.points);
        frame
            .verb_spans
            .extend([frame.verbs.len() as u32, command.verbs.len() as u32]);
        frame.verbs.extend(&command.verbs);
    }
    Scene {
        name: "random".into(),
        capability: String::new(),
        workload: String::new(),
        time_seconds: 0.0,
        width: SIZE,
        height: SIZE,
        commands: commands.len(),
        vello: frame,
        custom: CustomFrame { error: None },
    }
}

/// Pixels of `image` that no pixel of `other` within one step explains.
fn unexplained(image: &[u8], other: &[u8]) -> Vec<(u32, u32)> {
    let at = |x: u32, y: u32, channel: u32| ((y * SIZE + x) * 4 + channel) as usize;
    (0..SIZE * SIZE)
        .map(|index| (index % SIZE, index / SIZE))
        .filter(|&(x, y)| {
            (0..3).any(|channel| {
                let near = (y.saturating_sub(1)..=(y + 1).min(SIZE - 1)).flat_map(|ny| {
                    (x.saturating_sub(1)..=(x + 1).min(SIZE - 1))
                        .map(move |nx| other[at(nx, ny, channel)])
                });
                let (low, high) = near.fold((255, 0), |(low, high), v| (v.min(low), v.max(high)));
                let value = image[at(x, y, channel)];
                value < low.saturating_sub(TOLERANCE) || value > high.saturating_add(TOLERANCE)
            })
        })
        .collect()
}

#[test]
fn random_scenes_match_skia() {
    let gpu = Gpu::new().expect("a Vulkan adapter, lavapipe without a GPU");
    let mut runner = TestRunner::new(Config {
        cases: std::env::var("RANDOM_SCENES").map_or(400, |cases| cases.parse().unwrap()),
        rng_seed: RngSeed::Fixed(20_261_223),
        failure_persistence: None,
        ..Config::default()
    });
    let result = runner.run(&prop::collection::vec(command(), 1..4), |commands| {
        let scene = scene(&commands);
        let custom = gpu.custom(&scene).image().map_err(TestCaseError::fail)?;
        let (skia, _) = skia::render(&scene, 1).map_err(TestCaseError::fail)?;
        let extra = unexplained(&custom, &skia);
        let missing = unexplained(&skia, &custom);
        prop_assert!(
            extra.len() + missing.len() <= SLIVER_PIXELS * commands.len(),
            "{} pixels differ in the custom image, {} in Skia's, first {:?}",
            extra.len(),
            missing.len(),
            extra.iter().chain(&missing).take(8).collect::<Vec<_>>()
        );
        Ok(())
    });
    if let Err(error) = result {
        panic!("{error}");
    }
}
